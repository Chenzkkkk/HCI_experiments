param(
    [string]$MysqlContainer = "mysql-newbee",
    [string]$MysqlPassword = "123456",
    [string]$RedisContainer = "redis-stack-server"
)

$ErrorActionPreference = "Stop"

Write-Host "Updating carousel images in MySQL..."
docker exec $MysqlContainer mysql -uroot "-p$MysqlPassword" -D newbee_mall_db -e "UPDATE tb_newbee_mall_carousel SET carousel_url='/mall/image/swiper/banner01.jpg' WHERE carousel_id=5; UPDATE tb_newbee_mall_carousel SET carousel_url='/mall/image/swiper/banner02.jpg' WHERE carousel_id=2;"

Write-Host "Distributing goods into visible third-level categories..."
$categoryIds = docker exec $MysqlContainer mysql -N -B -uroot "-p$MysqlPassword" -D newbee_mall_db -e "SELECT category_id FROM tb_newbee_mall_goods_category WHERE category_level=3 ORDER BY category_id;"
$goodsIds = docker exec $MysqlContainer mysql -N -B -uroot "-p$MysqlPassword" -D newbee_mall_db -e "SELECT goods_id FROM tb_newbee_mall_goods_info WHERE goods_sell_status=0 ORDER BY goods_id;"
if ($categoryIds.Count -gt 0) {
    $batch = New-Object System.Collections.Generic.List[string]
    for ($i = 0; $i -lt $goodsIds.Count; $i++) {
        $goodsId = "$($goodsIds[$i])".Trim()
        if (-not $goodsId) {
            continue
        }
        $categoryId = "$($categoryIds[$i % $categoryIds.Count])".Trim()
        $batch.Add("UPDATE tb_newbee_mall_goods_info SET goods_category_id=$categoryId WHERE goods_id=$goodsId;")
        if ($batch.Count -ge 80) {
            docker exec $MysqlContainer mysql -uroot "-p$MysqlPassword" -D newbee_mall_db -e ($batch -join " ")
            $batch.Clear()
        }
    }
    if ($batch.Count -gt 0) {
        docker exec $MysqlContainer mysql -uroot "-p$MysqlPassword" -D newbee_mall_db -e ($batch -join " ")
    }
}

Write-Host "Rebuilding RedisSearch index idx:goods..."
docker exec $RedisContainer redis-cli FT.DROPINDEX idx:goods DD | Out-Null
docker exec $RedisContainer redis-cli FT.CREATE idx:goods ON HASH PREFIX 1 "goods:" SCHEMA goodsId NUMERIC goodsName TEXT goodsIntro TEXT goodsCoverImg TEXT goodsCategoryId NUMERIC sellingPrice NUMERIC tag TAG goodsSellStatus NUMERIC | Out-Null

$rows = docker exec $MysqlContainer mysql -N -B -uroot "-p$MysqlPassword" -D newbee_mall_db -e "SELECT goods_id, goods_name, goods_intro, goods_cover_img, goods_category_id, selling_price, IFNULL(NULLIF(tag,''),'none'), goods_sell_status FROM tb_newbee_mall_goods_info;"
foreach ($row in $rows) {
    $cols = $row -split "`t"
    if ($cols.Count -lt 8) {
        continue
    }
    docker exec $RedisContainer redis-cli HSET "goods:$($cols[0])" goodsId $cols[0] goodsName $cols[1] goodsIntro $cols[2] goodsCoverImg $cols[3] goodsCategoryId $cols[4] sellingPrice $cols[5] tag $cols[6] goodsSellStatus $cols[7] | Out-Null
}

Write-Host "ShopGuide runtime data is ready."

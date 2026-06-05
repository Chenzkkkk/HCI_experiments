package ltd.newbee.mall.controller.mall;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import ltd.newbee.mall.constant.Constants;
import ltd.newbee.mall.controller.base.BaseController;
import ltd.newbee.mall.core.entity.Goods;
import ltd.newbee.mall.core.entity.GoodsCategory;
import ltd.newbee.mall.core.entity.ShopCat;
import ltd.newbee.mall.core.entity.vo.MallUserVO;
import ltd.newbee.mall.core.entity.vo.SearchObjVO;
import ltd.newbee.mall.core.entity.vo.SearchPageCategoryVO;
import ltd.newbee.mall.core.entity.vo.SearchPageGoodsVO;
import ltd.newbee.mall.core.service.GoodsCategoryService;
import ltd.newbee.mall.core.service.GoodsService;
import ltd.newbee.mall.core.service.ShopCatService;
import ltd.newbee.mall.redis.JedisSearch;
import ltd.newbee.mall.util.MyBeanUtil;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.ResponseBody;
import redis.clients.jedis.search.Document;
import redis.clients.jedis.search.SearchResult;

import javax.servlet.http.HttpServletRequest;
import java.util.*;

@Controller
public class MallGoodsController extends BaseController {

    @Autowired
    private GoodsService goodsService;

    @Autowired
    private GoodsCategoryService goodsCategoryService;

    @Autowired
    private ShopCatService shopCatService;

    @Autowired
    private JedisSearch jedisSearch;

    private static final long SHOPGUIDE_SEARCH_PAGE_LIMIT = 96;

    @GetMapping("/shopguide/products")
    @ResponseBody
    public List<Map<String, Object>> shopguideProducts() {
        List<Goods> goodsList = goodsService.list(new QueryWrapper<Goods>()
                .eq("goods_sell_status", 0)
                .orderByAsc("goods_id")
                .last("limit 600"));
        Map<Long, String> categoryNameMap = new HashMap<>();
        List<Map<String, Object>> result = new ArrayList<>(goodsList.size());
        for (Goods goods : goodsList) {
            Map<String, Object> item = new LinkedHashMap<>();
            Long categoryId = goods.getGoodsCategoryId();
            String categoryName = "";
            if (categoryId != null) {
                if (!categoryNameMap.containsKey(categoryId)) {
                    GoodsCategory category = goodsCategoryService.getById(categoryId);
                    categoryNameMap.put(categoryId, category == null ? "" : category.getCategoryName());
                }
                categoryName = categoryNameMap.get(categoryId);
            }
            item.put("goodsId", goods.getGoodsId());
            item.put("goodsName", goods.getGoodsName());
            item.put("goodsIntro", goods.getGoodsIntro());
            item.put("goodsCoverImg", goods.getGoodsCoverImg());
            item.put("goodsCategoryId", categoryId);
            item.put("goodsCategoryName", categoryName);
            item.put("sellingPrice", goods.getSellingPrice());
            item.put("tag", goods.getTag());
            result.add(item);
        }
        return result;
    }

    @GetMapping("/search1")
    public String searchPage(SearchObjVO searchObjVO, HttpServletRequest request) {
        Page<SearchPageGoodsVO> page = getPage(request, Constants.GOODS_SEARCH_PAGE_LIMIT);
        String keyword = searchObjVO.getKeyword();
        IPage<Goods> iPage = goodsService.findMallGoodsListBySearch(page, searchObjVO);
        request.setAttribute("keyword", keyword);
        request.setAttribute("pageResult", iPage);
        request.setAttribute("orderBy", searchObjVO.getSidx());
        request.setAttribute("order", searchObjVO.getOrder());
        Long goodsCategoryId = searchObjVO.getGoodsCategoryId();
        if (goodsCategoryId != null) {
            Goods goods = new Goods();
            goods.setGoodsCategoryId(goodsCategoryId);
            SearchPageCategoryVO searchPageCategoryVO = new SearchPageCategoryVO();
            GoodsCategory thirdCategory = goodsCategoryService.getById(goodsCategoryId);
            GoodsCategory secondCategory = goodsCategoryService.getById(thirdCategory.getParentId());
            List<GoodsCategory> thirdCateGoryList = goodsCategoryService.list(new QueryWrapper<GoodsCategory>()
                    .eq("parent_id", thirdCategory.getParentId()));
            searchPageCategoryVO.setCurrentCategoryName(thirdCategory.getCategoryName());
            searchPageCategoryVO.setSecondLevelCategoryName(secondCategory.getCategoryName());
            searchPageCategoryVO.setThirdLevelCategoryList(thirdCateGoryList);
            request.setAttribute("goodsCategoryId", goodsCategoryId);
            request.setAttribute("searchPageCategoryVO", searchPageCategoryVO);
        }
        return "mall/search";
    }

    @GetMapping("/search")
    public String rsRearch(SearchObjVO searchObjVO, HttpServletRequest request) {
        String keyword = searchObjVO.getKeyword();
        String sgKind = normalizeExperimentKind(request.getParameter("sgKind"));
        Page<SearchPageGoodsVO> page = getPage(request, experimentSearchSize(keyword, request));
        long size = page.getSize();
        IPage<Goods> iPage = new Page<>(page.getCurrent(), size);
        Long goodsCategoryId = searchObjVO.getGoodsCategoryId();
        request.setAttribute("keyword", keyword);
        request.setAttribute("sgKind", sgKind);
        request.setAttribute("pageResult", iPage);
        request.setAttribute("orderBy", searchObjVO.getSidx());
        request.setAttribute("order", searchObjVO.getOrder());
        IPage<Goods> searchResultPage = searchWithRedisOrFallback(searchObjVO, page, size, sgKind);
        iPage.setTotal(searchResultPage.getTotal());
        iPage.setRecords(searchResultPage.getRecords());
        iPage.setPages(searchResultPage.getPages());
        if (goodsCategoryId != null) {
            Goods goods = new Goods();
            goods.setGoodsCategoryId(goodsCategoryId);
            SearchPageCategoryVO searchPageCategoryVO = new SearchPageCategoryVO();
            GoodsCategory thirdCategory = goodsCategoryService.getById(goodsCategoryId);
            GoodsCategory secondCategory = goodsCategoryService.getById(thirdCategory.getParentId());
            List<GoodsCategory> thirdCateGoryList = goodsCategoryService.list(new QueryWrapper<GoodsCategory>()
                    .eq("parent_id", thirdCategory.getParentId()));
            searchPageCategoryVO.setCurrentCategoryName(thirdCategory.getCategoryName());
            searchPageCategoryVO.setSecondLevelCategoryName(secondCategory.getCategoryName());
            searchPageCategoryVO.setThirdLevelCategoryList(thirdCateGoryList);
            request.setAttribute("goodsCategoryId", goodsCategoryId);
            request.setAttribute("searchPageCategoryVO", searchPageCategoryVO);
        }
        return "mall/search";
    }

    private long experimentSearchSize(String keyword, HttpServletRequest request) {
        if ("1".equals(request.getParameter("sgExp")) || shouldPreferFallback(keyword)) {
            return SHOPGUIDE_SEARCH_PAGE_LIMIT;
        }
        return Constants.GOODS_SEARCH_PAGE_LIMIT;
    }

    private IPage<Goods> searchWithRedisOrFallback(SearchObjVO searchObjVO, Page<SearchPageGoodsVO> page, long size, String sgKind) {
        // ShopGuide experiments keep T1/T2/T3 on the same retrieval and ranking path.
        // sgKind only constrains the product category so natural-language tasks do not mix phones, earphones and skincare.
        if (!sgKind.isEmpty()) {
            return fallbackSearch(searchObjVO, page, size, sgKind);
        }
        boolean preferFallback = shouldPreferFallback(searchObjVO.getKeyword());
        if (preferFallback) {
            IPage<Goods> fallbackResult = fallbackSearch(searchObjVO, page, size, sgKind);
            if (fallbackResult.getTotal() > 0) {
                return fallbackResult;
            }
        }
        Page<Goods> result = new Page<>(page.getCurrent(), size);
        try {
            SearchResult query = jedisSearch.search(Constants.GOODS_IDX_NAME, searchObjVO, page);
            List<Goods> list = new ArrayList<>();
            for (Document document : query.getDocuments()) {
                Map<String, Object> map = new HashMap<>();
                for (Map.Entry<String, Object> property : document.getProperties()) {
                    map.put(property.getKey(), property.getValue());
                }
                list.add(MyBeanUtil.toBean(map, Goods.class));
            }
            if (query.getTotalResults() > 0 && !hasBrokenText(list)) {
                result.setTotal(query.getTotalResults());
                result.setRecords(list);
                result.setPages((long) Math.ceil(query.getTotalResults() / (double) size));
                return result;
            }
        } catch (Exception ignored) {
            // RedisSearch can miss mixed Chinese/English natural-language tasks; use SQL/Java fallback below.
        }
        return fallbackSearch(searchObjVO, page, size, sgKind);
    }

    private boolean shouldPreferFallback(String keyword) {
        if (keyword == null) {
            return false;
        }
        String value = keyword.trim();
        return parseMaxPrice(value) != null
                || value.matches(".*(以内|以下|预算|适合|日常|基础|穿搭|保湿|清洁|书桌|学习|收纳|宿舍|家庭|功能|价位|数码|手机|拍照|续航|影音|娱乐|小米|红米|Redmi|iPhone|荣耀|OPPO|vivo|Note\\s*\\d|\\d\\s*SE|\\d\\s*Pro).*");
    }

    private IPage<Goods> fallbackSearch(SearchObjVO searchObjVO, Page<SearchPageGoodsVO> page, long size, String sgKind) {
        List<Goods> goodsList = goodsService.list(new QueryWrapper<Goods>()
                .eq("goods_sell_status", 0)
                .orderByAsc("goods_id")
                .last("limit 800"));
        String keyword = searchObjVO.getKeyword() == null ? "" : searchObjVO.getKeyword().trim();
        Long maxPrice = parseMaxPrice(keyword);
        List<String> terms = expandSearchTerms(keyword);
        String effectiveKind = sgKind.isEmpty() ? inferExperimentKind(keyword) : sgKind;
        List<GoodsScore> scored = new ArrayList<>();
        for (Goods goods : goodsList) {
            if (searchObjVO.getGoodsCategoryId() != null
                    && !Objects.equals(goods.getGoodsCategoryId(), searchObjVO.getGoodsCategoryId())) {
                continue;
            }
            if (!matchesExperimentKind(goods, effectiveKind)) {
                continue;
            }
            int score = scoreGoods(goods, keyword, terms, maxPrice);
            if (keyword.isEmpty() || score > 0) {
                scored.add(new GoodsScore(goods, score));
            }
        }
        scored.sort((a, b) -> {
            int scoreCompare = Integer.compare(b.score, a.score);
            if (scoreCompare != 0) {
                return scoreCompare;
            }
            return Long.compare(a.goods.getGoodsId(), b.goods.getGoodsId());
        });
        long total = scored.size();
        int from = (int) Math.min(page.offset(), total);
        int to = (int) Math.min(from + size, total);
        List<Goods> pageRecords = new ArrayList<>();
        for (GoodsScore goodsScore : scored.subList(from, to)) {
            pageRecords.add(goodsScore.goods);
        }
        Page<Goods> result = new Page<>(page.getCurrent(), size);
        result.setTotal(total);
        result.setPages((long) Math.ceil(total / (double) size));
        result.setRecords(pageRecords);
        return result;
    }

    private int scoreGoods(Goods goods, String keyword, List<String> terms, Long maxPrice) {
        String name = safe(goods.getGoodsName()).toLowerCase(Locale.ROOT);
        String text = String.join(" ",
                safe(goods.getGoodsName()),
                safe(goods.getGoodsIntro()),
                safe(goods.getTag())).toLowerCase(Locale.ROOT);
        String compactKeyword = compactSearchText(keyword);
        String compactName = compactSearchText(goods.getGoodsName());
        String compactText = compactSearchText(text);
        int score = 0;
        int lexicalHits = 0;
        if (compactKeyword.length() > 1 && compactText.contains(compactKeyword)) {
            lexicalHits += 2;
            score += compactName.contains(compactKeyword) ? 100 : 60;
        }
        for (String term : terms) {
            String normalizedTerm = term.toLowerCase(Locale.ROOT);
            String compactTerm = compactSearchText(term);
            if (!term.isEmpty() && (text.contains(normalizedTerm) || (!compactTerm.isEmpty() && compactText.contains(compactTerm)))) {
                lexicalHits++;
                score += name.contains(normalizedTerm) || (!compactTerm.isEmpty() && compactName.contains(compactTerm)) ? 18 : 10;
            }
        }
        if (!terms.isEmpty() && lexicalHits == 0) {
            return 0;
        }
        if (maxPrice != null) {
            if (goods.getSellingPrice() != null && goods.getSellingPrice() <= maxPrice) {
                score += 8;
            } else {
                score -= 8;
            }
        }
        return score;
    }

    private List<String> expandSearchTerms(String keyword) {
        LinkedHashSet<String> terms = new LinkedHashSet<>();
        String normalized = keyword.replaceAll("[，,。；;：:（）()/_-]", " ");
        for (String term : normalized.split("\\s+")) {
            term = term.trim();
            if (term.length() > 1
                    && !term.matches("\\d+")
                    && !term.matches(".*(以内|以下|预算|适合|一个|一件|商品|产品|基础|日常|用于).*")) {
                terms.add(term);
            }
        }
        if (keyword.contains("短袖") || keyword.contains("衣服") || keyword.contains("服饰") || keyword.contains("穿搭")) {
            terms.add("男式");
            terms.add("女式");
            terms.add("短袖");
            terms.add("T恤");
            terms.add("衬衫");
            terms.add("睡衣");
        }
        if (keyword.contains("文具") || keyword.contains("学习") || keyword.contains("书桌")) {
            terms.add("笔");
            terms.add("橡皮");
            terms.add("订书机");
            terms.add("笔记");
            terms.add("笔盒");
            terms.add("荧光笔");
            terms.add("圆珠笔");
        }
        if (keyword.contains("MUJI") || keyword.contains("无印") || keyword.contains("日常小物")
                || keyword.contains("基础用品") || keyword.contains("校园日常")) {
            terms.add("MUJI");
            terms.add("无印良品");
            terms.add("基础");
            terms.add("润肤");
            terms.add("化妆水");
            terms.add("乳液");
            terms.add("文具");
            terms.add("橡皮");
            terms.add("笔");
            terms.add("收纳");
            terms.add("聚丙烯");
        }
        if (keyword.contains("护肤") || keyword.contains("保湿") || keyword.contains("清洁")) {
            terms.add("化妆水");
            terms.add("乳液");
            terms.add("洁面");
            terms.add("保湿");
            terms.add("润肤");
            terms.add("面膜");
        }
        if (keyword.contains("收纳") || keyword.contains("整理") || keyword.contains("化妆")) {
            terms.add("化妆盒");
            terms.add("分装瓶");
            terms.add("喷雾");
            terms.add("PET");
            terms.add("PE");
            terms.add("聚丙烯");
        }
        boolean phoneIntent = isPhoneIntent(keyword);
        boolean earphoneIntent = isEarphoneIntent(keyword);
        if (phoneIntent) {
            terms.add("手机");
            terms.add("红米");
            terms.add("Redmi");
            terms.add("荣耀");
            terms.add("小米");
            terms.add("续航");
            terms.add("拍照");
            terms.add("AI双摄");
            terms.add("4000mAh");
        }
        if (keyword.contains("数码") || keyword.contains("电脑") || keyword.contains("影音")
                || keyword.contains("娱乐") || earphoneIntent || keyword.contains("平板")) {
            terms.add("Apple");
            terms.add("苹果");
            terms.add("MacBook");
            terms.add("电脑");
            terms.add("iPhone");
            if (!phoneIntent || earphoneIntent) {
                terms.add("耳机");
                terms.add("AirPods");
                terms.add("Beats");
                terms.add("Bose");
            }
            terms.add("平板");
            terms.add("手机");
        }
        if (keyword.contains("生活") || keyword.contains("宿舍") || keyword.contains("家用")) {
            terms.add("马桶刷");
            terms.add("玻璃");
            terms.add("壶");
            terms.add("香薰");
        }
        return new ArrayList<>(terms);
    }

    private Long parseMaxPrice(String keyword) {
        java.util.regex.Matcher matcher = java.util.regex.Pattern
                .compile("(\\d{1,5})\\s*(元|块)?\\s*(以内|以下|内|以下)")
                .matcher(keyword);
        if (matcher.find()) {
            return Long.parseLong(matcher.group(1));
        }
        return null;
    }

    private boolean matchesExperimentKind(Goods goods, String sgKind) {
        String kind = normalizeExperimentKind(sgKind);
        if (kind.isEmpty()) {
            return true;
        }
        String text = goodsSearchText(goods);
        if ("phone".equals(kind)) {
            return containsAny(text, "手机", "iphone", "redmi", "红米", "荣耀", "小米", "oppo", "vivo", "mate", "全网通", "双卡", "拍照手机", "游戏手机")
                    && !containsAny(text, "耳机", "耳麦", "airpods", "beats", "bose", "入耳", "线控", "有线耳机", "蓝牙耳机");
        }
        if ("earphone".equals(kind)) {
            return containsAny(text, "耳机", "耳麦", "airpods", "beats", "bose", "入耳", "线控", "有线耳机", "蓝牙耳机");
        }
        if ("skincare".equals(kind)) {
            return containsAny(text, "化妆水", "乳液", "洁面", "护肤", "爽肤", "保湿", "润肤", "敏感肌", "面膜");
        }
        return true;
    }

    private String inferExperimentKind(String keyword) {
        if (keyword == null) {
            return "";
        }
        if (isEarphoneIntent(keyword) && !isPhoneIntent(keyword)) {
            return "earphone";
        }
        if (isPhoneIntent(keyword)) {
            return "phone";
        }
        if (keyword.matches(".*(护肤|保湿|清洁|化妆水|乳液|洁面|面膜|敏感肌).*")) {
            return "skincare";
        }
        return "";
    }

    private boolean isPhoneIntent(String keyword) {
        return keyword != null
                && keyword.matches(".*(手机|拍照|续航|游戏机|红米|荣耀|小米|Redmi|iPhone|OPPO|vivo|Mate|Note\\s*\\d|\\d\\s*SE|\\d\\s*Pro|全网通|双卡).*");
    }

    private boolean isEarphoneIntent(String keyword) {
        return keyword != null
                && keyword.matches(".*(耳机|耳麦|AirPods|Beats|Bose|入耳|线控|蓝牙耳机|有线耳机).*");
    }

    private String normalizeExperimentKind(String value) {
        if (value == null) {
            return "";
        }
        String kind = value.trim().toLowerCase(Locale.ROOT);
        if ("phone".equals(kind) || "earphone".equals(kind) || "skincare".equals(kind)) {
            return kind;
        }
        return "";
    }

    private String goodsSearchText(Goods goods) {
        return String.join(" ",
                safe(goods.getGoodsName()),
                safe(goods.getGoodsIntro()),
                safe(goods.getTag())).toLowerCase(Locale.ROOT);
    }

    private String compactSearchText(String value) {
        if (value == null) {
            return "";
        }
        return value.toLowerCase(Locale.ROOT)
                .replaceAll("[\\s　\\-_/（）()【】\\[\\]·.,，。:：;；]+", "");
    }

    private boolean containsAny(String text, String... tokens) {
        for (String token : tokens) {
            if (text.contains(token.toLowerCase(Locale.ROOT))) {
                return true;
            }
        }
        return false;
    }

    private String safe(String value) {
        return value == null ? "" : value;
    }

    private boolean hasBrokenText(List<Goods> goodsList) {
        for (Goods goods : goodsList) {
            if (isBrokenText(goods.getGoodsName()) || isBrokenText(goods.getGoodsIntro())) {
                return true;
            }
        }
        return false;
    }

    private boolean isBrokenText(String value) {
        return value != null && value.matches(".*\\?{2,}.*");
    }

    private static class GoodsScore {
        private final Goods goods;
        private final int score;

        private GoodsScore(Goods goods, int score) {
            this.goods = goods;
            this.score = score;
        }
    }

    @GetMapping("/goods/detail/{goodsId}")
    public String detail(@PathVariable("goodsId") Long goodsId, HttpServletRequest request) {
        Goods goods = goodsService.getById(goodsId);
        request.setAttribute("cartItemId", 0);
        request.setAttribute("goodsCount", 0);
        // 查询购物车中是否有该商品
        MallUserVO userVO = (MallUserVO) session.getAttribute(Constants.MALL_USER_SESSION_KEY);
        if (userVO != null) {
            ShopCat shopCat = shopCatService.getOne(new QueryWrapper<ShopCat>()
                    .eq("user_id", userVO.getUserId())
                    .eq("goods_id", goodsId));
            request.setAttribute("goodsCount", 0);
            if (Objects.nonNull(shopCat)) {
                request.setAttribute("cartItemId", shopCat.getCartItemId());
                request.setAttribute("goodsCount", shopCat.getGoodsCount());
            }
        }
        request.setAttribute("goodsDetail", goods);
        return "mall/detail";
    }
}

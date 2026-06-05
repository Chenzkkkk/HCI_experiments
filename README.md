# ShopGuide-Pro

ShopGuide-Pro 是一个面向现代人机交互课程项目的电商导购实验系统。项目基于开源电商系统 `newbee-mall-pro` 改造，在真实可运行的 2D 商城页面上叠加实验导购层，用于比较三种商品决策交互方式：

- `T1` 无辅助搜索：用户只使用原商城搜索、分类、列表页和详情页。
- `T2` 聊天式导购：AI 通过聊天窗口给出文字建议、搜索词和推荐理由。
- `T3` 空间型导购：AI 在页面中通过动态入口、候选框选、聚光灯、理由卡片和候选切换引导用户完成选择。

本仓库只保留系统实现、实验数据采集、运行维护和统计分析相关代码；课程报告、论文正文、Word/Markdown/PPT 生成脚本和临时图稿不作为项目代码提交。

## Upstream And License

本项目不是从零实现的商城系统，而是在以下开源项目基础上进行 HCI 原型改造：

- Upstream repository: <https://github.com/wayn111/newbee-mall-pro>
- Upstream project: `newbee-mall-pro`, derived from `newbee-mall`
- Upstream license: GNU General Public License v3.0

原项目许可证文件保留为 [LICENSE](LICENSE)。本仓库作为派生修改版本同样遵循 GPL-3.0。公开或提交代码时需要保留原作者来源说明和 GPL-3.0 授权信息。

## Main Additions

- 实验入口：右上角头像入口，输入被试编号并选择 `T1/T2/T3`。
- 拉丁方顺序建议：后端根据已有数据推荐下一个被试应执行的任务顺序。
- 标准化任务面板：每轮生成品类、预算、功能、评分、评论量、好评率和配送等约束。
- 三条件界面隔离：T1 不显示导购；T2 只显示聊天式导购；T3 只显示空间型导购。
- 共享候选评分模型：基于品类、价格、语义关键词、评分、评论、好评率、配送和风险生成候选池。
- 空间型导购：动态导购入口、候选商品框选、聚光灯遮罩、候选切换和悬停理由卡片。
- 实验日志：记录搜索、点击、页面停留、错误尝试、空间引导、加入购物车和主观问卷。

## Important Files

| Path | Purpose |
| --- | --- |
| `src/main/java/ltd/newbee/mall/controller/mall/ShopGuideExperimentController.java` | 实验事件写入、被试顺序建议、导购解释接口。 |
| `src/main/java/ltd/newbee/mall/controller/mall/MallGoodsController.java` | 搜索兼容增强和实验品类过滤。 |
| `src/main/resources/static/mall/js/shopguide.js` | 实验交互主逻辑：任务生成、条件切换、候选排序、日志记录、空间引导。 |
| `src/main/resources/static/mall/styles/shopguide.css` | 实验浮窗、任务面板、动态导购入口、聚光灯和候选卡片样式。 |
| `src/main/resources/static/mall/js/search.js` | 商城搜索结果页交互兼容。 |
| `scripts/dev_init_shopguide_runtime.ps1` | 本地开发时初始化轮播图、商品分类和 RedisSearch 索引。 |
| `scripts/rebuild_shopguide_data.py` | 删除无效单轮数据后重建聚合 CSV/NDJSON。 |
| `scripts/analyze_shopguide_experiment.py` | 可选统计分析脚本，只输出 CSV 统计结果，不生成报告文档。 |

## Requirements

- JDK 8+，推荐 JDK 8 或 17。
- Maven 3.6+。
- MySQL 8.0。
- Redis 6+ 或 Redis Stack。
- 可选：DeepSeek API Key，用于 T2/T3 导购解释文本生成。

本地测试时可使用 Docker 启动 MySQL、Redis 和 RabbitMQ。当前开发配置默认：

- MySQL: `localhost:3307/newbee_mall_db`
- Redis: `localhost:6379`
- App: `http://localhost:84/newbeemall/index`

## Configuration

复制 `.env.example` 为本地 `.env`，或直接使用环境变量配置。不要提交真实密钥。

```powershell
$env:MYSQL_MASTER_PASSWORD='<local_mysql_password>'
$env:MYSQL_SLAVE_PASSWORD='<local_mysql_password>'
$env:WAYN_UPLOAD_DIR=(Join-Path (Resolve-Path .) 'upload\upload')
$env:DEEPSEEK_API_KEY='your_deepseek_api_key'
```

DeepSeek 只用于把本地候选商品和评分依据转写成自然语言解释。候选池、成功判定、最优命中和匹配得分均由本地多目标评分模型生成，不由大模型直接指定答案。如果没有配置 `DEEPSEEK_API_KEY` 或接口调用失败，系统会自动使用本地模板解释，实验流程不会中断。

## Build And Run

构建：

```powershell
mvn -q -DskipTests package
```

运行：

```powershell
java -jar target\newbee-mall.jar --spring.profiles.active=dev
```

访问：

```text
http://localhost:84/newbeemall/index
```

如果分类、轮播图或搜索索引异常，可在 MySQL/Redis 启动后运行：

```powershell
.\scripts\dev_init_shopguide_runtime.ps1
```

## Experiment Data

实验数据默认写入项目运行目录下的 `shopguide-data/`。该目录包含被试编号、行为路径和问卷数据，默认加入 `.gitignore`，不建议提交到公开仓库。

主要结构：

```text
shopguide-data/
  T1/<roundId>/
  T2/<roundId>/
  T3/<roundId>/
  task-summary.csv
  survey-summary.csv
  events.ndjson
```

每轮子文件夹通常包含：

- `events.ndjson`：搜索、点击、停留、空间引导、完成等事件流。
- `task-summary.csv`：完成时间、失败次数、点击数、搜索次数、候选得分、是否成功等。
- `survey-summary.csv`：寻找容易度、选择信心、任务负荷、辅助有用性等主观量表。

如果手动删除无效被试或无效轮次，运行下面命令重建聚合文件：

```powershell
python scripts\rebuild_shopguide_data.py --data-dir shopguide-data
```

可选统计分析：

```powershell
python scripts\analyze_shopguide_experiment.py --data-root shopguide-data --output-dir analysis-output --agent-time-penalty-sec 5
```

该脚本只输出 CSV 统计结果，例如清洗后试次、描述统计、Friedman 检验、Wilcoxon-Holm 两两比较、Cochran Q、McNemar-Holm 和时间惩罚敏感性分析。

## Public Repository Safety

公开仓库注意事项：

- 不提交 `.env`、数据库密码、DeepSeek API Key、支付宝密钥等私密配置。
- 不提交 `shopguide-data/`、`analysis-output/`、日志、上传文件、构建产物或课程报告文档。
- 不提交 `target/`、`logs/`、`upload/`、Python 缓存和 IDE 缓存。
- 保留 GPL-3.0 许可证和上游项目来源说明。

## Status

当前版本包含完整的商城实验运行逻辑、T1/T2/T3 三条件导购界面、统一行为记录、被试顺序建议、数据重建脚本和可选 CSV 统计分析脚本。课程报告和论文相关产物已从仓库代码中移除。

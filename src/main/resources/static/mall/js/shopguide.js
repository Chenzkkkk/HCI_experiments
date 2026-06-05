(function () {
    "use strict";

    var SETTINGS_KEY = "shopguide.settings.v4";
    var SESSION_KEY = "shopguide.session.v3";
    var LOG_KEY = "shopguide.logs.v3";
    var CHAT_HISTORY_KEY = "shopguide.chat.v1";
    var HELP_KEY = "shopguide.helpSeen.v3";
    var NEED_HISTORY_KEY = "shopguide.needHistory.v1";
    var PARTICIPANT_NEED_HISTORY_KEY = "shopguide.participantNeedHistory.v1";
    var CLIENT_ID_KEY = "shopguide.clientId.v1";
    var PRODUCT_LIMIT = 600;
    var CANDIDATE_COUNT = 5;
    var EVALUATION_POOL_COUNT = 8;
    var MAX_ATTEMPTS = 3;
    var DEFAULT_WEIGHTS = {
        semantic: 1,
        price: 1,
        rating: 1,
        reviews: 1,
        positive: 1,
        ship: 1,
        risk: 1
    };
    var productsCache = null;
    var activeSpotlight = null;
    var pageLoadedAt = Date.now();
    var lastDwellSentMs = 0;
    var suggestedParticipantId = "";
    var participantSuggestionData = null;
    var participantSuggestionPromise = null;
    var CLASSIC_ASSISTANT_NAME = "问径顾问";
    var SPATIAL_ASSISTANT_NAME = "光迹向导";
    var TASK_KIND_PLANS = [
        { T1: "phone", T2: "earphone", T3: "skincare" },
        { T1: "phone", T2: "skincare", T3: "earphone" },
        { T1: "earphone", T2: "phone", T3: "skincare" },
        { T1: "earphone", T2: "skincare", T3: "phone" },
        { T1: "skincare", T2: "phone", T3: "earphone" },
        { T1: "skincare", T2: "earphone", T3: "phone" }
    ];

    var TASKS = {
        T1: {
            condition: "control",
            title: "T1 无辅助",
            badge: "无辅助",
            brief: "纯传统商城页面：只能靠搜索框、分类导航和商品列表自己找。"
        },
        T2: {
            condition: "baseline",
            title: "T2 聊天式导购",
            badge: "聊天式",
            brief: "传统聊天导购：只给文字搜索建议和候选推荐，不在页面上标注。"
        },
        T3: {
            condition: "spatial",
            title: "T3 空间型导购",
            badge: "空间型",
            brief: "空间型导购：用聚光灯、遮罩和页面标注一步一步引导。"
        }
    };

    var NEEDS = [
        {
            id: "muji-skincare-under-200",
            title: "MUJI 基础护肤品",
            kind: "skincare",
            description: "找一件 <strong>200 元以内</strong>、适合宿舍日常使用的 <strong>MUJI 基础护肤品</strong>：品类必须是化妆水、乳液或洁面类，要求温和、评价可靠、配送不要太慢。",
            query: "200元以内 无印良品 MUJI 基础护肤 化妆水 乳液 洁面",
            terms: ["MUJI", "无印良品", "化妆水", "乳液", "洁面", "护肤"],
            synonyms: ["滋润", "高保湿", "敏感肌", "基础护肤", "温和"],
            maxPrice: 200,
            minRating: 4.4,
            minReviews: 180,
            minPositive: 88,
            maxShipDays: 4,
            criteria: ["品类限定为 MUJI 基础护肤品", "价格不超过 200 元", "适合宿舍日常护肤", "评分至少 4.4", "评论量至少 180", "好评率至少 88%", "配送不超过 4 天"]
        },
        {
            id: "phone-under-1500",
            title: "入门长续航手机",
            kind: "phone",
            description: "找一台 <strong>1500 元以内</strong>、适合日常使用并侧重 <strong>续航或拍照</strong> 的手机：不能只看价格，还要兼顾评论量、好评率、配送速度和功能关键词。",
            query: "1500元以内 续航好 拍照 手机 红米 荣耀 小米",
            terms: ["手机", "红米", "荣耀", "小米", "Redmi", "续航", "拍照"],
            synonyms: ["4000mAh", "AI双摄", "全网通", "大屏"],
            maxPrice: 1500,
            minRating: 4.3,
            minReviews: 260,
            minPositive: 86,
            maxShipDays: 3,
            criteria: ["价格不超过 1500 元", "优先续航或拍照", "评分至少 4.3", "评论量至少 260", "好评率至少 86%", "配送不超过 3 天"]
        },
        {
            id: "phone-photo-under-2500",
            title: "拍照娱乐手机",
            kind: "phone",
            description: "找一台 <strong>2500 元以内</strong>、适合拍照、刷视频和轻度游戏的 <strong>高性价比手机</strong>：需要在拍照/性能/口碑/配送之间做综合权衡。",
            query: "2500元以内 拍照 娱乐 游戏 手机 小米 荣耀 华为 Redmi 红米",
            terms: ["手机", "小米", "荣耀", "华为", "Redmi", "红米", "拍照", "游戏"],
            synonyms: ["AI四摄", "超清", "全面屏", "大屏", "续航"],
            maxPrice: 2500,
            minRating: 4.45,
            minReviews: 300,
            minPositive: 88,
            maxShipDays: 4,
            criteria: ["价格不超过 2500 元", "适合拍照、视频和轻度游戏", "评分至少 4.45", "评论量至少 300", "好评率至少 88%", "配送不超过 4 天"]
        },
        {
            id: "earphone-under-300",
            title: "通勤学习耳机",
            kind: "earphone",
            description: "找一副 <strong>300 元以内</strong>、适合通勤和学习时听课/听音乐的 <strong>耳机</strong>：品类必须是耳机，要求评价可靠、好评率高、配送速度合理。",
            query: "300元以内 通勤 学习 听课 音乐 耳机 华为 小米 Apple Beats Bose",
            terms: ["耳机", "AirPods", "Beats", "Bose", "华为", "小米", "Apple"],
            synonyms: ["原装", "入耳", "有线", "蓝牙", "通勤", "音乐", "听课"],
            maxPrice: 300,
            minRating: 4.3,
            minReviews: 160,
            minPositive: 87,
            maxShipDays: 4,
            criteria: ["品类限定为耳机", "价格不超过 300 元", "适合通勤/学习/听课", "评分至少 4.3", "评论量至少 160", "好评率至少 87%", "配送不超过 4 天"]
        },
        {
            id: "premium-phone-under-6000",
            title: "中高端拍照手机",
            kind: "phone",
            description: "找一台 <strong>6000 元以内</strong>、适合拍照、性能和长期使用的 <strong>中高端手机</strong>：需要同时满足预算、性能线索、用户口碑和配送条件。",
            query: "6000元以内 拍照 性能 长期使用 手机 iPhone 华为 小米 荣耀 OPPO vivo",
            terms: ["手机", "iPhone", "华为", "小米", "荣耀", "OPPO", "vivo", "拍照"],
            synonyms: ["Pro", "AI", "全面屏", "超广角", "旗舰", "性能"],
            minPrice: 1500,
            maxPrice: 6000,
            minRating: 4.5,
            minReviews: 320,
            minPositive: 89,
            maxShipDays: 3,
            criteria: ["定位为中高端手机", "价格 1500-6000 元", "适合拍照、性能和长期使用", "评分至少 4.5", "评论量至少 320", "好评率至少 89%", "配送不超过 3 天"]
        }
    ];

    function ready(callback) {
        if (document.readyState === "loading") {
            document.addEventListener("DOMContentLoaded", callback);
        } else {
            callback();
        }
    }

    function readJson(key, fallback) {
        try {
            var raw = window.localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (error) {
            return fallback;
        }
    }

    function writeJson(key, value) {
        window.localStorage.setItem(key, JSON.stringify(value));
    }

    function makeId(prefix) {
        return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    }

    function getClientId() {
        var existing = window.localStorage.getItem(CLIENT_ID_KEY);
        if (existing) return existing;
        var next = makeId("client");
        window.localStorage.setItem(CLIENT_ID_KEY, next);
        return next;
    }

    function apiBase() {
        if (window._ctx) return window._ctx;
        var parts = window.location.pathname.split("/").filter(Boolean);
        return parts.length ? "/" + parts[0] + "/" : "/";
    }

    function pageUrl(path) {
        return apiBase() + path.replace(/^\//, "");
    }

    function apiJson(path) {
        if (!window.fetch) return Promise.resolve(null);
        return window.fetch(pageUrl(path), { credentials: "same-origin" })
            .then(function (response) { return response.ok ? response.json() : null; })
            .catch(function () { return null; });
    }

    function assetUrl(path) {
        if (!path) return "";
        if (/^https?:\/\//i.test(path)) return path;
        return apiBase().replace(/\/$/, "") + (path.charAt(0) === "/" ? path : "/" + path);
    }

    function sanitize(text) {
        return (text == null ? "" : String(text)).replace(/\s+/g, " ").trim();
    }

    function escapeHtml(text) {
        return sanitize(text).replace(/[&<>"']/g, function (char) {
            return {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                "\"": "&quot;",
                "'": "&#039;"
            }[char];
        });
    }

    function currentPage() {
        var path = window.location.pathname;
        if (document.querySelector("[data-sg-detail='true']")) return "detail";
        if (path.indexOf("/search") >= 0) return "search";
        if (path.indexOf("/shopCart") >= 0) return "cart";
        return "index";
    }

    function currentProductContext() {
        var detail = document.querySelector("[data-sg-detail='true']");
        if (!detail) return {};
        return {
            productId: detail.getAttribute("data-sg-product-id") || "",
            productName: detail.getAttribute("data-sg-product-name") || "",
            productPrice: detail.getAttribute("data-sg-product-price") || ""
        };
    }

    function currentSearchKeyword() {
        var params = new URLSearchParams(window.location.search || "");
        var input = document.querySelector("#keyword");
        return sanitize(input && input.value) || sanitize(params.get("keyword"));
    }

    function taskMeta(taskId) {
        return TASKS[String(taskId || "").toUpperCase()] || TASKS.T1;
    }

    function getSession() {
        return readJson(SESSION_KEY, null);
    }

    function setSession(session) {
        writeJson(SESSION_KEY, session);
        return session;
    }

    function clearSession() {
        window.localStorage.removeItem(SESSION_KEY);
        writeJson(LOG_KEY, []);
        removeSpotlight();
        var root = document.getElementById("shopguide-root");
        if (root) root.classList.remove("sg-demand-open", "sg-classic-open", "sg-avatar-open");
    }

    function shouldClearSessionForPlainEntry() {
        if (currentPage() !== "index") {
            return false;
        }
        var params = new URLSearchParams(window.location.search || "");
        if (params.get("sgRound") || params.get("sgTask") || params.get("keepTask") === "1") {
            return false;
        }
        return !!getSession();
    }

    function getLogs() {
        return readJson(LOG_KEY, []);
    }

    function setLogs(logs) {
        writeJson(LOG_KEY, logs);
        updateLogCount();
    }

    function sendBackendEvent(row, options) {
        var payload = JSON.stringify(row);
        var url = pageUrl("shopguide/event");
        if (options && options.beacon && navigator.sendBeacon) {
            navigator.sendBeacon(url, new Blob([payload], { type: "application/json" }));
            return;
        }
        if (!window.fetch) return;
        window.fetch(url, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: payload,
            keepalive: !!(options && options.keepalive)
        }).catch(function () {});
    }

    function logEvent(event, detail, options) {
        var session = getSession() || {};
        var meta = taskMeta(session.taskId);
        var logs = getLogs();
        var productContext = currentProductContext();
        var row = {
            eventId: makeId("evt"),
            timestamp: new Date().toISOString(),
            clientId: getClientId(),
            sessionId: session.sessionId || "",
            roundId: session.roundId || "",
            participantId: session.participantId || "",
            taskId: session.taskId || "",
            condition: meta.condition,
            needId: session.need ? session.need.id : "",
            targetId: session.target ? session.target.id : "",
            targetName: session.target ? session.target.name : "",
            acceptedCandidateIds: candidateIds(session).join("|"),
            evaluationCandidateIds: evaluationCandidateIds(session).join("|"),
            startedAt: session.startedAt || "",
            elapsedMs: session.startedAtMs ? Date.now() - Number(session.startedAtMs) : "",
            page: currentPage(),
            pageUrl: window.location.href,
            path: window.location.pathname,
            searchKeyword: currentSearchKeyword(),
            currentProductId: productContext.productId || "",
            currentProductName: productContext.productName || "",
            failureCount: session.failureCount || 0,
            event: event,
            detail: detail || {}
        };
        logs.push(row);
        setLogs(logs);
        sendBackendEvent(row, options || {});
        return row;
    }

    function requestRecommendationReason(session) {
        if (!session || !session.need || !(session.acceptedCandidates || []).length || !window.fetch) {
            return Promise.resolve({ provider: "", reason: "" });
        }
        return window.fetch(pageUrl("shopguide/recommendation-reason"), {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                need: {
                    id: session.need.id,
                    title: session.need.title,
                    description: stripHtml(session.need.description),
                    criteria: session.need.criteria || []
                },
                candidates: recommendationCandidates(session),
                preferencePrompt: session.preferencePrompt || "",
                preferenceWeights: session.preferenceWeights || DEFAULT_WEIGHTS
            })
        }).then(function (response) {
            return response.ok ? response.json() : null;
        }).then(function (payload) {
            var data = payload && (payload.data || payload.map || payload);
            return {
                provider: sanitize(data && data.provider),
                reason: sanitize(data && data.reason)
            };
        }).catch(function () {
            return { provider: "", reason: "" };
        });
    }

    function requestAssistantChat(session, channel, userText) {
        if (!session || !session.need || !window.fetch) {
            return Promise.resolve({ provider: "", message: "" });
        }
        return window.fetch(pageUrl("shopguide/assistant-chat"), {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                channel: channel,
                userText: sanitize(userText),
                need: {
                    id: session.need.id,
                    title: session.need.title,
                    description: stripHtml(session.need.description),
                    criteria: session.need.criteria || [],
                    query: session.need.query || ""
                },
                candidates: recommendationCandidates(session),
                preferencePrompt: session.preferencePrompt || "",
                preferenceWeights: session.preferenceWeights || DEFAULT_WEIGHTS
            })
        }).then(function (response) {
            return response.ok ? response.json() : null;
        }).then(function (payload) {
            var data = payload && (payload.data || payload.map || payload);
            return {
                provider: sanitize(data && data.provider),
                message: sanitize(data && data.message)
            };
        }).catch(function () {
            return { provider: "", message: "" };
        });
    }

    function assistantMessageText(result) {
        return typeof result === "string" ? sanitize(result) : sanitize(result && result.message);
    }

    function assistantProvider(result) {
        return typeof result === "string" ? "" : sanitize(result && result.provider);
    }

    function recommendationCandidates(session) {
        return ((session && session.acceptedCandidates) || []).slice().sort(function (a, b) {
            return Number(b.score || 0) - Number(a.score || 0);
        }).slice(0, CANDIDATE_COUNT);
    }

    function getChatHistoryStore() {
        return readJson(CHAT_HISTORY_KEY, {}) || {};
    }

    function setChatHistoryStore(store) {
        writeJson(CHAT_HISTORY_KEY, store || {});
    }

    function chatHistoryKey(session) {
        return session && session.roundId ? String(session.roundId) : "";
    }

    function saveChatMessage(channel, kind, content, isHtml) {
        var session = getSession();
        var key = chatHistoryKey(session);
        if (!key || !channel) return;
        var store = getChatHistoryStore();
        store[key] = store[key] || {};
        store[key][channel] = store[key][channel] || [];
        store[key][channel].push({
            kind: kind === "user" ? "user" : "ai",
            content: String(content || ""),
            html: !!isHtml,
            timestamp: Date.now()
        });
        store[key][channel] = store[key][channel].slice(-40);
        Object.keys(store).slice(0, Math.max(0, Object.keys(store).length - 24)).forEach(function (oldKey) {
            delete store[oldKey];
        });
        setChatHistoryStore(store);
    }

    function restoreChatMessages(channel, session, chat) {
        var key = chatHistoryKey(session);
        var store = getChatHistoryStore();
        var rows = key && store[key] && store[key][channel] ? store[key][channel] : [];
        rows.forEach(function (row) {
            var message = document.createElement("div");
            message.className = "sg-msg " + (row.html ? "sg-rich " : "") + (row.kind === "user" ? "sg-user" : "sg-ai");
            if (row.html) {
                message.innerHTML = row.content || "";
            } else {
                message.textContent = row.content || "";
            }
            chat.appendChild(message);
        });
        chat.scrollTop = chat.scrollHeight;
    }

    function hasChatHistory(channel, session) {
        var key = chatHistoryKey(session);
        var store = getChatHistoryStore();
        return !!(key && store[key] && store[key][channel] && store[key][channel].length);
    }

    function stripHtml(html) {
        var node = document.createElement("div");
        node.innerHTML = html || "";
        return sanitize(node.textContent || node.innerText || "");
    }

    var T1_SEARCH_PROMPTS = {
        "muji-skincare-under-200": "MUJI 护肤 200以内 化妆水 乳液",
        "phone-under-1500": "1500以内 续航 拍照 手机 红米 荣耀",
        "phone-photo-under-2500": "2500以内 拍照 游戏 手机 小米 荣耀",
        "earphone-under-300": "300以内 通勤 学习 耳机 华为 小米",
        "premium-phone-under-6000": "6000以内 中高端 拍照 性能 手机"
    };

    function conciseSearchPrompt(need) {
        if (!need) return "";
        if (T1_SEARCH_PROMPTS[need.id]) return T1_SEARCH_PROMPTS[need.id];
        var terms = (need.terms || []).slice(0, 5);
        var prefix = need.maxPrice ? need.maxPrice + "以内" : "";
        return sanitize([prefix].concat(terms).join(" "));
    }

    function fullNeedPrompt(need) {
        if (!need) return "";
        var pieces = [stripHtml(need.description)];
        if (need.criteria && need.criteria.length) {
            pieces.push("具体要求：" + need.criteria.join("；"));
        }
        return sanitize(pieces.join(" "));
    }

    function standardPromptForSession(session) {
        var need = session && session.need;
        if (!need) return "";
        var meta = taskMeta(session.taskId);
        return meta.condition === "control" ? conciseSearchPrompt(need) : fullNeedPrompt(need);
    }

    function promptKindLabel(meta) {
        return meta.condition === "control" ? "统一搜索词" : "统一助手提示词";
    }

    function promptHintText(meta) {
        if (meta.condition === "control") {
            return "请复制到商城搜索框。它是短关键词，不是完整任务句子，用来模拟普通用户日常检索。";
        }
        return "请复制到右下角导购助手输入框；输入框会自动预填这段文本，直接发送即可。";
    }

    function standardPromptHtml(session, meta) {
        var prompt = standardPromptForSession(session);
        if (!prompt) return "";
        return [
            "<div class='sg-standard-prompt'>",
            "<div class='sg-standard-prompt-head'><span>" + escapeHtml(promptKindLabel(meta)) + "</span><button class='sg-btn sg-copy-prompt' data-sg-action='copyPrompt' type='button'>复制</button></div>",
            "<textarea readonly data-sg-standard-prompt>" + escapeHtml(prompt) + "</textarea>",
            "<p>" + escapeHtml(promptHintText(meta)) + "</p>",
            "</div>"
        ].join("");
    }

    function copyStandardPrompt() {
        var session = getSession();
        var prompt = standardPromptForSession(session);
        if (!prompt) return;
        var textarea = document.querySelector("#shopguide-root [data-sg-standard-prompt]");
        function done() {
            showToast("已复制本轮统一文本。");
            logEvent("standard_prompt_copy", {
                taskId: session.taskId,
                condition: taskMeta(session.taskId).condition,
                prompt: prompt
            });
        }
        function fallback() {
            if (!textarea) {
                showToast("请手动复制任务面板中的统一文本。");
                return;
            }
            textarea.focus();
            textarea.select();
            try {
                document.execCommand("copy");
                done();
            } catch (error) {
                showToast("请手动复制任务面板中的统一文本。");
            }
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(prompt).then(done).catch(fallback);
        } else {
            fallback();
        }
    }

    function normalizedModelKey(value) {
        return sanitize(value).toLowerCase().replace(/[\s　\-_（）()【】\[\]·.,，。:：;；]+/g, "");
    }

    function getSettings() {
        return Object.assign({ panelOpen: false }, readJson(SETTINGS_KEY, {}) || {});
    }

    function setSettings(patch) {
        writeJson(SETTINGS_KEY, Object.assign(getSettings(), patch || {}));
    }

    function normalizeProduct(item) {
        return {
            id: String(item.goodsId || item.id || ""),
            name: sanitize(item.goodsName || item.name),
            intro: sanitize(item.goodsIntro || item.intro),
            price: Number(item.sellingPrice || item.price || 0),
            categoryId: item.goodsCategoryId || item.categoryId || "",
            categoryName: sanitize(item.goodsCategoryName || item.categoryName),
            image: item.goodsCoverImg || item.image || "",
            tag: sanitize(item.tag),
            href: pageUrl("goods/detail/" + (item.goodsId || item.id))
        };
    }

    function collectProductsFromDom() {
        var seen = {};
        return Array.prototype.slice.call(document.querySelectorAll("[data-sg-product='true']")).map(function (node) {
            var link = node.querySelector("a[href*='/goods/detail/']");
            var id = sanitize(node.getAttribute("data-sg-product-id"));
            if (!id && link) {
                var match = link.getAttribute("href").match(/detail\/(\d+)/);
                id = match ? match[1] : "";
            }
            if (!id || seen[id]) return null;
            seen[id] = true;
            return normalizeProduct({
                goodsId: id,
                goodsName: node.getAttribute("data-sg-product-name") || sanitize(node.textContent).slice(0, 40),
                goodsIntro: node.getAttribute("data-sg-product-intro"),
                sellingPrice: node.getAttribute("data-sg-product-price"),
                goodsCategoryId: node.getAttribute("data-sg-category-id"),
                goodsCategoryName: node.getAttribute("data-sg-category-name"),
                goodsCoverImg: node.querySelector("img") ? node.querySelector("img").getAttribute("src") : ""
            });
        }).filter(Boolean);
    }

    function loadProducts() {
        if (productsCache) return Promise.resolve(productsCache);
        return fetch(pageUrl("shopguide/products"), { credentials: "same-origin" })
            .then(function (response) { return response.ok ? response.json() : []; })
            .then(function (items) {
                productsCache = (items || []).map(normalizeProduct).filter(function (item) {
                    return item.id && item.name && item.image;
                });
                if (!productsCache.length) productsCache = collectProductsFromDom();
                renderHomepageProductPool(productsCache);
                return productsCache;
            })
            .catch(function () {
                productsCache = collectProductsFromDom();
                renderHomepageProductPool(productsCache);
                return productsCache;
            });
    }

    function productText(product) {
        return (product.name + " " + product.intro + " " + product.tag + " " + product.categoryName).toLowerCase();
    }

    function productKind(product) {
        var text = productText(product);
        if (/(耳机|airpods|beats|bose|入耳|有线耳麦|蓝牙耳麦|线控耳机)/i.test(text)) return "earphone";
        if (/(化妆水|乳液|洁面|护肤|爽肤水|保湿|洁面泡沫|敏感肌)/i.test(text)) return "skincare";
        if (/(手机|iphone|redmi|红米|荣耀|oppo|vivo|mate|全网通|双卡|拍照手机|游戏手机)/i.test(text)) return "phone";
        if (/(短袖|t恤|t-shirt|上衣|男式|女式|服饰|穿搭)/i.test(text)) return "apparel";
        return "other";
    }

    function matchesNeedKind(product, need) {
        if (!need || !need.kind) return true;
        return productKind(product) === need.kind;
    }

    function stableHash(value) {
        var text = String(value || "");
        var hash = 2166136261;
        for (var i = 0; i < text.length; i += 1) {
            hash ^= text.charCodeAt(i);
            hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
        }
        return Math.abs(hash >>> 0);
    }

    function productMetrics(product) {
        var seed = stableHash((product.id || "") + product.name);
        var rating = Math.min(4.95, 3.95 + (seed % 100) / 100);
        var reviews = 80 + (seed % 3400);
        var positive = 82 + (Math.floor(seed / 7) % 17);
        var shipDays = 1 + (Math.floor(seed / 13) % 5);
        var repurchase = 18 + (Math.floor(seed / 17) % 56);
        var risk = 1 + (Math.floor(seed / 19) % 9);
        return {
            rating: Math.round(rating * 10) / 10,
            reviews: reviews,
            positive: positive,
            shipDays: shipDays,
            repurchase: repurchase,
            risk: risk
        };
    }

    function phoneFeatureScore(text) {
        var score = 0;
        [
            /4800万|6400万|四摄|三摄|双摄|超清|拍照|ai摄/i,
            /骁龙|麒麟|游戏|液冷|性能|pro/i,
            /note\s*8|note\s*7|note8|note7|9\s*se|9se|note\s*8\s*pro/i,
            /4000mah|4500mah|快充|nfc/i
        ].forEach(function (pattern) {
            if (pattern.test(text)) score += 8;
        });
        if (/redmi\s*7a|红米\s*7a|redmi\s*7(?!\s*note)|红米7(?!a)/i.test(text)) score -= 12;
        return score;
    }

    function premiumPhoneFeatureScore(product, text, need) {
        var score = 0;
        if (product.price > 0 && product.price <= 800) score -= 70;
        else if (product.price > 0 && product.price < 1500) score -= 34;
        else if (product.price >= 1800 && product.price <= need.maxPrice) score += 14;
        [
            /iphone|mate|p30|pro|k20|荣耀v20|v20|旗舰/i,
            /骁龙855|骁龙845|麒麟980|麒麟810|a13|a12|性能/i,
            /4800万|6400万|4000万|徕卡|三摄|四摄|超广角|拍照/i,
            /全面屏|oled|amoled|nfc|快充|8gb|128gb|256gb/i
        ].forEach(function (pattern) {
            if (pattern.test(text)) score += 12;
        });
        if (/redmi\s*7a|redmi\s*7(?!\s*note)|红米\s*7a|红米7(?!a)|入门|青春版/i.test(text)) score -= 34;
        return score;
    }

    function metricsHtml(product) {
        var metrics = productMetrics(product);
        return [
            "<div class='sg-metrics' data-sg-metrics='true'>",
            "<span>评分 " + metrics.rating.toFixed(1) + "</span>",
            "<span>评论 " + metrics.reviews + "</span>",
            "<span>好评 " + metrics.positive + "%</span>",
            "<span>" + metrics.shipDays + "天达</span>",
            "<span>复购 " + metrics.repurchase + "%</span>",
            "<span>风险 " + metrics.risk + "%</span>",
            "</div>"
        ].join("");
    }

    function splitDetailText(text) {
        var value = sanitize(text);
        if (!value) return [];
        value = value.replace(/[＊*]\s*/g, "\n* ");
        var lines = value.split(/\n+/).map(function (line) {
            return sanitize(line.replace(/^[*＊]\s*/, ""));
        }).filter(Boolean);
        if (lines.length <= 1) {
            lines = value.split(/(?<=[。！？?])\s*/).map(sanitize).filter(Boolean);
        }
        return lines.filter(function (line, index, arr) {
            return line.length > 0 && arr.indexOf(line) === index;
        }).slice(0, 18);
    }

    function enhanceDetailContent() {
        var container = document.querySelector("[data-sg-detail-content='true']");
        if (!container || container.getAttribute("data-sg-rich") === "true") return;
        if (container.querySelector("img")) {
            container.setAttribute("data-sg-rich", "true");
            return;
        }
        var lines = splitDetailText(container.textContent || "");
        if (lines.length < 2) return;
        var featureLines = [];
        var questionLines = [];
        var restLines = [];
        lines.forEach(function (line) {
            if (/如何|是否|支持|设置|模式|问题|faq|FAQ|能否|可以|怎么/.test(line)) {
                questionLines.push(line);
            } else if (/像素|相机|屏幕|续航|NFC|OTG|Vulkan|快充|mAh|GB|内存|处理器|AI|全网通|配送|售后|材质|尺寸/.test(line)) {
                featureLines.push(line);
            } else {
                restLines.push(line);
            }
        });
        if (!featureLines.length) featureLines = restLines.splice(0, Math.min(5, restLines.length));
        var summary = restLines.slice(0, 3);
        var questions = questionLines.slice(0, 8);
        var features = featureLines.slice(0, 8);
        container.innerHTML = [
            "<section class='sg-detail-rich'>",
            "<div class='sg-detail-section sg-detail-main'><h3>商品说明</h3>",
            summary.length ? "<p>" + escapeHtml(summary.join(" ")) + "</p>" : "<p>" + escapeHtml(lines[0]) + "</p>",
            "</div>",
            "<div class='sg-detail-section'><h3>关键参数</h3><ul>",
            features.map(function (line) { return "<li>" + escapeHtml(line) + "</li>"; }).join(""),
            "</ul></div>",
            "<div class='sg-detail-section sg-detail-wide'><h3>购买前核对</h3><ul>",
            (questions.length ? questions : lines.slice(0, 6)).map(function (line) { return "<li>" + escapeHtml(line) + "</li>"; }).join(""),
            "</ul></div>",
            "</section>"
        ].join("");
        container.setAttribute("data-sg-rich", "true");
    }

    function basePreferenceWeights() {
        return Object.assign({}, DEFAULT_WEIGHTS);
    }

    function preferenceWeightsFromText(text) {
        var value = sanitize(text).toLowerCase();
        var weights = basePreferenceWeights();
        if (!value) return weights;
        if (/(便宜|价格|预算|性价比|省钱|划算|不贵|低价|price|cheap)/.test(value)) weights.price = 1.45;
        if (/(功能|需求|用途|匹配|拍照|续航|音质|保湿|清洁|性能|通勤|学习|semantic|match)/.test(value)) weights.semantic = 1.35;
        if (/(评分|分数|星级|口碑|评价高|rating)/.test(value)) weights.rating = 1.35;
        if (/(评论|销量|热度|很多人|review|reviews)/.test(value)) weights.reviews = 1.25;
        if (/(好评|满意|差评少|positive)/.test(value)) weights.positive = 1.3;
        if (/(快|配送|到货|急用|物流|ship|delivery)/.test(value)) weights.ship = 1.25;
        if (/(售后|风险|退换|稳定|可靠|别踩雷|risk|safe)/.test(value)) weights.risk = 1.35;
        return weights;
    }

    function preferenceSummary(weights) {
        weights = Object.assign(basePreferenceWeights(), weights || {});
        var labels = [];
        if (weights.price > 1.1) labels.push("价格/预算");
        if (weights.semantic > 1.1) labels.push("功能匹配");
        if (weights.rating > 1.1) labels.push("评分");
        if (weights.reviews > 1.1) labels.push("评论量");
        if (weights.positive > 1.1) labels.push("好评率");
        if (weights.ship > 1.1) labels.push("配送速度");
        if (weights.risk > 1.1) labels.push("售后风险");
        return labels.length ? labels.join("、") : "任务默认约束";
    }

    function scoreForNeed(product, need, weights) {
        weights = Object.assign(basePreferenceWeights(), weights || {});
        if (!matchesNeedKind(product, need)) return 0;
        var text = productText(product);
        var metrics = productMetrics(product);
        var score = 0;
        var lexicalHits = 0;
        need.terms.forEach(function (term) {
            if (text.indexOf(term.toLowerCase()) >= 0) {
                lexicalHits += 1;
                score += Math.round(16 * weights.semantic);
            }
        });
        need.synonyms.forEach(function (term) {
            if (text.indexOf(term.toLowerCase()) >= 0) {
                lexicalHits += 1;
                score += Math.round(6 * weights.semantic);
            }
        });
        if (lexicalHits === 0) return 0;
        if (need.maxPrice && product.price > 0) {
            if (product.price <= need.maxPrice) score += Math.round(12 * weights.price);
            if (product.price <= need.maxPrice * 0.7) score += Math.round(4 * weights.price);
            if (product.price > need.maxPrice) score -= Math.round(12 * weights.price);
        }
        if (need.minPrice && product.price > 0) {
            if (product.price >= need.minPrice) score += Math.round(8 * weights.price);
            if (product.price < need.minPrice) score -= Math.round(18 * weights.price);
        }
        if (need.minRating) score += metrics.rating >= need.minRating ? Math.round(10 * weights.rating) : -Math.round(8 * weights.rating);
        if (need.minReviews) score += metrics.reviews >= need.minReviews ? Math.round(8 * weights.reviews) : -Math.round(6 * weights.reviews);
        if (need.minPositive) score += metrics.positive >= need.minPositive ? Math.round(8 * weights.positive) : -Math.round(6 * weights.positive);
        if (need.maxShipDays) score += metrics.shipDays <= need.maxShipDays ? Math.round(6 * weights.ship) : -Math.round(4 * weights.ship);
        score += metrics.risk <= 5 ? Math.round(3 * weights.risk) : -Math.round(2 * weights.risk);
        if (need.id === "phone-photo-under-2500") {
            score += phoneFeatureScore(text);
            if (product.price >= 1000 && product.price <= need.maxPrice) score += Math.round(6 * weights.semantic);
        }
        if (need.id === "premium-phone-under-6000") {
            score += premiumPhoneFeatureScore(product, text, need);
        }
        if (product.image) score += 2;
        return score;
    }

    function lexicalHitCount(product, need) {
        var text = productText(product);
        var hits = 0;
        (need.terms || []).concat(need.synonyms || []).forEach(function (term) {
            if (term && text.indexOf(String(term).toLowerCase()) >= 0) hits += 1;
        });
        return hits;
    }

    function requirementFailures(product, need) {
        var failures = [];
        if (!product || !need) return ["缺少商品或任务信息"];
        var metrics = productMetrics(product);
        if (!matchesNeedKind(product, need)) failures.push("品类不一致");
        if (need.minPrice && product.price > 0 && product.price < need.minPrice) failures.push("价格/定位低于任务要求");
        if (need.maxPrice && product.price > need.maxPrice) failures.push("价格超过预算");
        if (need.minRating && metrics.rating < need.minRating) failures.push("评分低于要求");
        if (need.minReviews && metrics.reviews < need.minReviews) failures.push("评论量不足");
        if (need.minPositive && metrics.positive < need.minPositive) failures.push("好评率低于要求");
        if (need.maxShipDays && metrics.shipDays > need.maxShipDays) failures.push("配送速度不满足要求");
        if (lexicalHitCount(product, need) < 2) failures.push("功能/场景关键词匹配不足");
        return failures;
    }

    function strictEligible(product, need) {
        return requirementFailures(product, need).length === 0 && scoreForNeed(product, need) > 0;
    }

    function rankedStrictForNeed(products, need, weights) {
        return rankedForNeed(products, need, weights).filter(function (item) {
            return strictEligible(item.product, need);
        });
    }

    function qualityForRank(rank) {
        return Math.max(0.35, Math.round((1 - (Math.max(1, rank) - 1) * 0.1) * 100) / 100);
    }

    function rankedForNeed(products, need, weights) {
        return products.map(function (product) {
            return { product: product, score: scoreForNeed(product, need, weights) };
        }).filter(function (item) {
            return item.score > 0;
        }).sort(function (a, b) {
            if (b.score !== a.score) return b.score - a.score;
            return a.product.price - b.product.price;
        });
    }

    function candidateReason(product, need, score, weights) {
        weights = Object.assign(basePreferenceWeights(), weights || {});
        var metrics = productMetrics(product);
        var parts = [];
        if (need.kind && matchesNeedKind(product, need)) parts.push("品类一致");
        if (need.maxPrice && product.price <= need.maxPrice) parts.push("价格在预算内");
        if (need.minRating && metrics.rating >= need.minRating) parts.push("评分达标");
        if (need.minReviews && metrics.reviews >= need.minReviews) parts.push("评论量充足");
        if (need.minPositive && metrics.positive >= need.minPositive) parts.push("好评率较高");
        if (need.maxShipDays && metrics.shipDays <= need.maxShipDays) parts.push("配送较快");
        if (metrics.risk <= 5) parts.push("售后风险低");
        var text = productText(product);
        var hit = (need.terms || []).filter(function (term) {
            return text.indexOf(String(term).toLowerCase()) >= 0;
        }).slice(0, 2);
        if (hit.length) parts.unshift("匹配 " + hit.join(" / "));
        if (preferenceSummary(weights) !== "任务默认约束") parts.unshift("优先 " + preferenceSummary(weights));
        return "综合分 " + score + "，" + (parts.length ? parts.slice(0, 4).join("、") : "与需求语义接近");
    }

    function candidateReasonHtml(candidate, index, session) {
        var metrics = candidate.metrics || {};
        var need = session && session.need ? session.need : {};
        var points = [];
        if (need.kind) points.push("品类与本轮需求一致，避免跨品类干扰。");
        if (candidate.price && need.maxPrice) {
            points.push("价格 " + candidate.price + " 元，在 " + need.maxPrice + " 元预算内。");
        }
        if (metrics.rating || metrics.reviews || metrics.positive) {
            points.push("口碑指标：" + [
                metrics.rating ? "评分 " + Number(metrics.rating).toFixed(1) : "",
                metrics.reviews ? "评论 " + metrics.reviews : "",
                metrics.positive ? "好评 " + metrics.positive + "%" : ""
            ].filter(Boolean).join("，") + "。");
        }
        if (metrics.shipDays || metrics.risk) {
            points.push("交易指标：" + [
                metrics.shipDays ? metrics.shipDays + " 天达" : "",
                metrics.risk ? "售后风险 " + metrics.risk + "%" : ""
            ].filter(Boolean).join("，") + "。");
        }
        points = points.slice(0, 4);
        return [
            "<div class='sg-candidate-reason-inner'>",
            "<strong>候选 " + (index + 1) + " · 推荐依据</strong>",
            "<div class='sg-candidate-score'>综合分 " + escapeHtml(candidate.score || "") + "</div>",
            "<ul class='sg-candidate-points'>",
            points.map(function (point) { return "<li>" + escapeHtml(point) + "</li>"; }).join(""),
            "</ul>",
            "<p class='sg-candidate-summary'>" + escapeHtml(candidate.reason || "多维匹配较高") + "</p>",
            "<em>点击卡片进入详情；同型号不同卖方/SKU 仍需核对。</em>",
            "</div>"
        ].join("");
    }

    function searchKeywordForProduct(product) {
        var name = sanitize(product && product.name);
        if (!name) return "";
        var modelMatch = name.match(/(?:Redmi\s*Note\s*\d+\s*Pro|Redmi\s*Note\s*\d+|Redmi\s*\d+|小米\s*\d+\s*SE|小米\s*\d+\s*Pro|小米\s*\d+|iPhone\s*\d+\s*Plus|iPhone\s*\d+|荣耀\s*\w+|OPPO\s*\w+|vivo\s*\w+)/i);
        if (modelMatch) {
            return sanitize(modelMatch[0]).replace(/\s+/g, " ");
        }
        return name.split(/\s+/).slice(0, 4).join(" ");
    }

    function clipText(text, limit) {
        var value = sanitize(text);
        return value.length > limit ? value.slice(0, limit - 1) + "…" : value;
    }

    function candidateMetricText(candidate) {
        var metrics = candidate.metrics || {};
        var parts = ["¥" + candidate.price];
        if (metrics.rating) parts.push("评分 " + Number(metrics.rating).toFixed(1));
        if (metrics.reviews) parts.push("评论 " + metrics.reviews);
        if (metrics.positive) parts.push("好评 " + metrics.positive + "%");
        if (metrics.shipDays) parts.push(metrics.shipDays + "天达");
        if (metrics.risk) parts.push("风险 " + metrics.risk + "%");
        return parts.join(" · ");
    }

    function classicRecommendationHtml(session, modelMessage, provider) {
        var need = session && session.need ? session.need : {};
        var candidates = recommendationCandidates(session);
        var title = "综合判断";
        var thinking = clipText(modelMessage || "我会按预算、功能匹配、评分评论、好评率、配送速度和售后风险综合比较候选；下面的商品都来自当前商城数据。", 280);
        var cards = candidates.map(function (candidate, index) {
            var keyword = candidate.searchKeyword || searchKeywordForProduct(candidate);
            return [
                "<li class='sg-rec-card'>",
                "<div class='sg-rec-rank'>推荐 " + (index + 1) + "</div>",
                "<strong>" + escapeHtml(candidate.name) + "</strong>",
                "<p class='sg-rec-meta'>" + escapeHtml(candidateMetricText(candidate)) + "</p>",
                "<p class='sg-rec-keyword'>稳定搜索词：<code>" + escapeHtml(keyword) + "</code></p>",
                "<p class='sg-rec-reason'>" + escapeHtml(candidate.reason || "与任务需求匹配") + "</p>",
                "</li>"
            ].join("");
        }).join("");
        return [
            "<div class='sg-rec'>",
            "<h4>" + title + "</h4>",
            "<p class='sg-rec-thinking'>" + escapeHtml(thinking) + "</p>",
            "<p class='sg-rec-query'>先用任务检索：<code>" + escapeHtml(need.query || "") + "</code></p>",
            cards ? "<ol class='sg-rec-list'>" + cards + "</ol>" : "<p class='sg-rec-empty'>当前候选不足，请先按任务关键词搜索。</p>",
            "<p class='sg-rec-next'>建议先复制某个具体搜索词定位商品，再比较卡片中的价格、评分、评论量、好评率、配送和风险，最后选择你认为最均衡的一款加入购物车。</p>",
            "</div>"
        ].join("");
    }

    function compactCandidate(item, rank, need, weights) {
        var metrics = productMetrics(item.product);
        return {
            id: String(item.product.id),
            name: item.product.name,
            price: item.product.price,
            score: item.score,
            rank: rank,
            metrics: metrics,
            searchKeyword: searchKeywordForProduct(item.product),
            reason: candidateReason(item.product, need, item.score, weights)
        };
    }

    function compactEvaluationCandidate(item, rank, need, weights) {
        var candidate = compactCandidate(item, rank, need, weights);
        candidate.qualityScore = qualityForRank(rank);
        candidate.requirementFailures = [];
        candidate.evaluation = true;
        return candidate;
    }

    function candidateIds(session) {
        if (session && session.acceptedCandidateIds && session.acceptedCandidateIds.length) {
            return session.acceptedCandidateIds.map(String);
        }
        if (session && session.acceptedCandidates && session.acceptedCandidates.length) {
            return session.acceptedCandidates.map(function (item) { return String(item.id); });
        }
        return session && session.target ? [String(session.target.id)] : [];
    }

    function evaluationCandidateIds(session) {
        if (session && session.evaluationCandidateIds && session.evaluationCandidateIds.length) {
            return session.evaluationCandidateIds.map(String);
        }
        if (session && session.evaluationCandidates && session.evaluationCandidates.length) {
            return session.evaluationCandidates.map(function (item) { return String(item.id); });
        }
        return candidateIds(session);
    }

    function evaluationCandidateByProduct(session, product) {
        if (!session || !product || !session.need) return null;
        var candidates = session.evaluationCandidates || session.acceptedCandidates || [];
        for (var i = 0; i < candidates.length; i += 1) {
            if (String(candidates[i].id) === String(product.id)) {
                return strictEligible(product, session.need) ? candidates[i] : null;
            }
        }
        if (!strictEligible(product, session.need)) return null;
        var productModel = normalizedModelKey(searchKeywordForProduct(product));
        var productName = normalizedModelKey(product.name + " " + product.intro);
        for (var j = 0; j < candidates.length; j += 1) {
            var candidate = candidates[j];
            var candidateModel = normalizedModelKey(candidate.searchKeyword || candidate.name);
            var candidateName = normalizedModelKey(candidate.name);
            var sameModel = candidateModel && productModel && (productModel === candidateModel || productName.indexOf(candidateModel) >= 0 || candidateName.indexOf(productModel) >= 0);
            if (!sameModel) continue;
            return {
                id: String(product.id),
                name: product.name,
                price: product.price,
                score: scoreForNeed(product, session.need, session.preferenceWeights),
                rank: candidate.rank,
                qualityScore: Math.max(0.35, Number(candidate.qualityScore || qualityForRank(candidate.rank)) - 0.05),
                metrics: productMetrics(product),
                searchKeyword: searchKeywordForProduct(product),
                reason: "与第 " + candidate.rank + " 档候选属于同型号/同系列 SKU，且严格满足本轮指标。",
                evaluationEquivalent: true
            };
        }
        return null;
    }

    function candidateById(session, productId) {
        var id = String(productId);
        var candidates = (session && session.acceptedCandidates) || [];
        for (var i = 0; i < candidates.length; i += 1) {
            if (String(candidates[i].id) === id) return candidates[i];
        }
        var equivalent = equivalentCandidateByProduct(session, findProductById(productId));
        if (equivalent) return equivalent;
        if (session && session.target && String(session.target.id) === id) {
            return {
                id: String(session.target.id),
                name: session.target.name,
                score: session.targetScore || 0,
                rank: session.targetRank || 1,
                reason: "历史单候选兼容"
            };
        }
        return null;
    }

    function equivalentCandidateByProduct(session, product) {
        if (!session || !session.need || !product || !matchesNeedKind(product, session.need)) return null;
        var productModel = normalizedModelKey(searchKeywordForProduct(product));
        var productName = normalizedModelKey(product.name + " " + product.intro);
        if (!productModel && !productName) return null;
        var candidates = (session.acceptedCandidates || []);
        for (var i = 0; i < candidates.length; i += 1) {
            var candidate = candidates[i];
            var candidateModel = normalizedModelKey(candidate.searchKeyword || candidate.name);
            var candidateName = normalizedModelKey(candidate.name);
            var sameModel = candidateModel && productModel && (productModel === candidateModel || productName.indexOf(candidateModel) >= 0 || candidateName.indexOf(productModel) >= 0);
            if (!sameModel) continue;
            var score = scoreForNeed(product, session.need, session.preferenceWeights);
            if (score <= 0 || !strictEligible(product, session.need)) continue;
            return {
                id: String(product.id),
                name: product.name,
                price: product.price,
                score: score,
                rank: candidate.rank,
                metrics: productMetrics(product),
                searchKeyword: searchKeywordForProduct(product),
                reason: "与候选" + candidate.rank + "属于同型号/同系列 SKU，且仍满足本轮多维需求。"
            };
        }
        return null;
    }

    function primaryCandidate(session) {
        return session && session.acceptedCandidates && session.acceptedCandidates.length
            ? session.acceptedCandidates[0]
            : (session && session.target ? {
                id: String(session.target.id),
                name: session.target.name,
                score: session.targetScore || 0,
                rank: session.targetRank || 1
            } : null);
    }

    function getNeedHistory() {
        return readJson(NEED_HISTORY_KEY, []);
    }

    function rememberNeed(needId) {
        var next = [needId].concat(getNeedHistory().filter(function (item) {
            return item !== needId;
        }));
        writeJson(NEED_HISTORY_KEY, next.slice(0, Math.max(NEEDS.length - 1, 1)));
    }

    function participantHistoryKey(participantId) {
        return sanitize(participantId || "anonymous").replace(/[^\w.-]/g, "_") || "anonymous";
    }

    function getParticipantNeedHistory(participantId) {
        var store = readJson(PARTICIPANT_NEED_HISTORY_KEY, {}) || {};
        return store[participantHistoryKey(participantId)] || [];
    }

    function rememberParticipantNeed(participantId, taskId, need) {
        if (!need) return;
        var key = participantHistoryKey(participantId);
        var store = readJson(PARTICIPANT_NEED_HISTORY_KEY, {}) || {};
        var history = (store[key] || []).filter(function (item) {
            return item && item.taskId !== taskId;
        });
        history.push({
            taskId: taskId,
            needId: need.id,
            kind: need.kind,
            timestamp: new Date().toISOString()
        });
        store[key] = history.slice(-6);
        writeJson(PARTICIPANT_NEED_HISTORY_KEY, store);
    }

    function participantKindPlan(participantId) {
        var index = stableHash(participantHistoryKey(participantId)) % TASK_KIND_PLANS.length;
        return TASK_KIND_PLANS[index];
    }

    function preferredKindForTask(participantId, taskId) {
        var plan = participantKindPlan(participantId);
        return plan[taskId] || "";
    }

    function chooseNeedAndTarget(products, taskId, participantId) {
        var viable = NEEDS.map(function (need) {
            var ranked = rankedForNeed(products, need);
            var strictRanked = rankedStrictForNeed(products, need);
            return { need: need, ranked: ranked, strictRanked: strictRanked };
        }).filter(function (item) {
            return item.ranked.length >= 12 && item.strictRanked.length >= CANDIDATE_COUNT;
        });
        if (!viable.length) {
            viable = NEEDS.map(function (need) {
                var ranked = rankedForNeed(products, need);
                var strictRanked = rankedStrictForNeed(products, need);
                return { need: need, ranked: ranked, strictRanked: strictRanked };
            }).filter(function (item) {
                return item.ranked.length >= 5 && item.strictRanked.length >= 3;
            });
        }
        if (!viable.length) {
            var fallbackRanked = rankedForNeed(products, NEEDS[0]);
            viable = [{ need: NEEDS[0], ranked: fallbackRanked, strictRanked: rankedStrictForNeed(products, NEEDS[0]) }];
        }
        var participantHistory = getParticipantNeedHistory(participantId);
        var usedKinds = participantHistory.map(function (item) { return item.kind; }).filter(Boolean);
        var usedNeedIds = participantHistory.map(function (item) { return item.needId; }).filter(Boolean);
        var preferredKind = preferredKindForTask(participantId, taskId);
        var preferred = viable.filter(function (item) {
            return item.need.kind === preferredKind && usedNeedIds.indexOf(item.need.id) < 0;
        });
        if (!preferred.length) {
            preferred = viable.filter(function (item) {
                return item.need.kind === preferredKind;
            });
        }
        if (!preferred.length) {
            preferred = viable.filter(function (item) {
                return usedKinds.indexOf(item.need.kind) < 0 && usedNeedIds.indexOf(item.need.id) < 0;
            });
        }
        if (!preferred.length) {
            preferred = viable.filter(function (item) {
                return usedKinds.indexOf(item.need.kind) < 0;
            });
        }
        if (preferred.length) {
            viable = preferred;
        }
        var history = getNeedHistory();
        var fresh = viable.filter(function (item) {
            return history.indexOf(item.need.id) < 0 && usedNeedIds.indexOf(item.need.id) < 0;
        });
        if (fresh.length) {
            viable = fresh;
        } else if (viable.length > 1) {
            var notLast = viable.filter(function (item) {
                return item.need.id !== history[0];
            });
            if (notLast.length) viable = notLast;
        }
        var selected = viable[Math.floor(Math.random() * viable.length)];
        var strictRankedPool = selected.strictRanked.length ? selected.strictRanked : selected.ranked;
        var highQualityWindow = strictRankedPool.slice(0, Math.min(EVALUATION_POOL_COUNT, strictRankedPool.length));
        if (highQualityWindow.length < CANDIDATE_COUNT) {
            highQualityWindow = strictRankedPool.slice(0, Math.min(CANDIDATE_COUNT, strictRankedPool.length));
        }
        var maxStart = Math.max(0, highQualityWindow.length - CANDIDATE_COUNT);
        var start = maxStart > 0 ? Math.floor(Math.random() * Math.min(maxStart + 1, 5)) : 0;
        var candidateItems = highQualityWindow.slice(start, start + CANDIDATE_COUNT);
        if (candidateItems.length < CANDIDATE_COUNT) {
            candidateItems = strictRankedPool.slice(0, Math.min(CANDIDATE_COUNT, strictRankedPool.length));
        }
        var acceptedCandidates = candidateItems.map(function (item) {
            return compactCandidate(item, strictRankedPool.indexOf(item) + 1, selected.need);
        });
        var evaluationItems = strictRankedPool.slice(0, Math.min(EVALUATION_POOL_COUNT, strictRankedPool.length));
        var evaluationCandidates = evaluationItems.map(function (item, index) {
            return compactEvaluationCandidate(item, index + 1, selected.need);
        });
        var targetItem = evaluationItems[0] || candidateItems[0] || selected.ranked[0];
        var target = targetItem.product;
        return {
            need: selected.need,
            target: target,
            targetRank: strictRankedPool.indexOf(targetItem) + 1,
            targetScore: targetItem.score,
            acceptedCandidates: acceptedCandidates,
            acceptedCandidateIds: acceptedCandidates.map(function (item) { return String(item.id); }),
            evaluationCandidates: evaluationCandidates,
            evaluationCandidateIds: evaluationCandidates.map(function (item) { return String(item.id); }),
            candidates: selected.ranked.slice(0, 96).map(function (item) { return item.product; })
        };
    }

    function updateSpatialCandidatesFromPreference(session, products, promptText) {
        if (!session || !session.need || !products || !products.length) return false;
        var weights = preferenceWeightsFromText(promptText);
        var allowedIds = evaluationCandidateIds(session);
        var ranked = rankedStrictForNeed(products, session.need, weights).filter(function (item) {
            return !allowedIds.length || allowedIds.indexOf(String(item.product.id)) >= 0;
        });
        if (ranked.length < CANDIDATE_COUNT) return false;
        var candidateItems = ranked.slice(0, CANDIDATE_COUNT);
        var acceptedCandidates = candidateItems.map(function (item) {
            return compactCandidate(item, ranked.indexOf(item) + 1, session.need, weights);
        });
        session.preferencePrompt = sanitize(promptText);
        session.preferenceWeights = weights;
        session.acceptedCandidates = acceptedCandidates;
        session.acceptedCandidateIds = acceptedCandidates.map(function (item) { return String(item.id); });
        if (!session.evaluationCandidates || !session.evaluationCandidates.length) {
            session.evaluationCandidates = ranked.slice(0, Math.min(EVALUATION_POOL_COUNT, ranked.length)).map(function (item, index) {
                return compactEvaluationCandidate(item, index + 1, session.need, weights);
            });
            session.evaluationCandidateIds = session.evaluationCandidates.map(function (item) { return String(item.id); });
        }
        session.candidates = ranked.slice(0, 96).map(function (item) { return item.product; });
        session.candidateReasonsSpoken = false;
        session.searchGuideStage = "";
        session.detailGuideStage = "";
        setSession(session);
        logEvent("preference_model_update", {
            promptText: session.preferencePrompt,
            preferenceWeights: weights,
            preferenceSummary: preferenceSummary(weights),
            acceptedCandidateIds: session.acceptedCandidateIds
        });
        return true;
    }

    function refreshSessionCandidatesIfNeeded(products) {
        var session = getSession();
        if (!session || session.completed || !session.need || !products || !products.length) return false;
        var shouldRefresh = session.need.id === "premium-phone-under-6000" && (session.acceptedCandidates || []).some(function (candidate) {
            return Number(candidate.price || 0) > 0 && Number(candidate.price || 0) < 1200;
        });
        if (!shouldRefresh) return false;
        var ranked = rankedStrictForNeed(products, session.need, session.preferenceWeights);
        if (ranked.length < CANDIDATE_COUNT) return false;
        var candidateItems = ranked.slice(0, CANDIDATE_COUNT);
        var acceptedCandidates = candidateItems.map(function (item) {
            return compactCandidate(item, ranked.indexOf(item) + 1, session.need, session.preferenceWeights);
        });
        var targetItem = candidateItems[0] || ranked[0];
        session.target = targetItem.product;
        session.targetRank = ranked.indexOf(targetItem) + 1;
        session.targetScore = targetItem.score;
        session.acceptedCandidates = acceptedCandidates;
        session.acceptedCandidateIds = acceptedCandidates.map(function (item) { return String(item.id); });
        session.evaluationCandidates = ranked.slice(0, Math.min(EVALUATION_POOL_COUNT, ranked.length)).map(function (item, index) {
            return compactEvaluationCandidate(item, index + 1, session.need, session.preferenceWeights);
        });
        session.evaluationCandidateIds = session.evaluationCandidates.map(function (item) { return String(item.id); });
        session.candidates = ranked.slice(0, 96).map(function (item) { return item.product; });
        session.candidateReasonsSpoken = false;
        session.searchGuideStage = "";
        session.detailGuideStage = "";
        setSession(session);
        logEvent("candidate_model_refresh", {
            reason: "premium_low_end_candidates_removed",
            acceptedCandidateIds: session.acceptedCandidateIds
        });
        return true;
    }

    function renderHomepageProductPool(products) {
        var container = document.getElementById("shopguide-product-pool");
        if (!container || container.getAttribute("data-sg-rendered") === "true") return;
        var items = products.slice(0, PRODUCT_LIMIT);
        container.setAttribute("data-sg-rendered", "true");
        container.innerHTML = "<div class='sg-pool-inner'><div class='sg-pool-head'><h2>实验商品池</h2><span>展示 " + items.length + " 件真实商品，覆盖上传图片和分类页</span></div><div class='sg-pool-grid'></div></div>";
        var grid = container.querySelector(".sg-pool-grid");
        items.forEach(function (product) {
            var card = document.createElement("a");
            card.className = "sg-pool-card";
            card.href = product.href;
            card.setAttribute("data-sg-product", "true");
            card.setAttribute("data-sg-product-id", product.id);
            card.setAttribute("data-sg-product-name", product.name);
            card.setAttribute("data-sg-product-intro", product.intro);
            card.setAttribute("data-sg-product-price", product.price);
            card.setAttribute("data-sg-category-id", product.categoryId || "");
            card.setAttribute("data-sg-category-name", product.categoryName || "");
            card.innerHTML = "<img src='" + escapeHtml(assetUrl(product.image)) + "' alt='" + escapeHtml(product.name) + "' loading='lazy'><strong>" + escapeHtml(product.name) + "</strong><p>" + escapeHtml(product.categoryName || product.intro || "实验商品") + "</p><span>¥" + escapeHtml(product.price) + "</span>" + metricsHtml(product);
            grid.appendChild(card);
        });
    }

    function buildRoot() {
        if (document.getElementById("shopguide-root")) return;
        var root = document.createElement("section");
        root.id = "shopguide-root";
        document.body.classList.remove("sg-has-testbar");
        root.innerHTML = [
            "<div class='sg-account-widget' aria-label='被试账号入口'>",
            "<button class='sg-account-fab' data-sg-action='accountToggle' type='button' title='被试入口'><span data-sg-avatar-initial>P</span></button>",
            "<section class='sg-account-panel'>",
            "<div class='sg-account-head'><strong>被试账号</strong><button class='sg-icon-btn' data-sg-action='accountClose' type='button' title='关闭'>x</button></div>",
            "<label>测试编号 / 用户名<input class='sg-account-input' data-sg-top='participantId' placeholder='正在读取建议编号'></label>",
            "<p class='sg-account-tip' data-sg-top='suggestion'>系统会根据已保存数据给出未使用的建议编号。</p>",
            "<div class='sg-order-suggestion' data-sg-top='orderSuggestion'><p>正在读取拉丁方顺序建议...</p></div>",
            "<div class='sg-account-tasks' role='group' aria-label='任务类型'><button data-sg-task='T1' type='button'>T1 无辅助</button><button data-sg-task='T2' type='button'>T2 聊天式</button><button data-sg-task='T3' type='button'>T3 空间型</button></div>",
            "<button class='sg-btn sg-primary sg-account-start' data-sg-action='startTask' type='button'>确认信息并生成任务</button>",
            "<div class='sg-account-actions'><button class='sg-btn' data-sg-action='togglePanel' type='button'>任务面板</button><button class='sg-btn' data-sg-action='help' type='button'>说明</button></div>",
            "<p class='sg-account-status' data-sg-top='status'>尚未开始</p>",
            "</section>",
            "</div>",
            "<button class='sg-task-tab' data-sg-action='togglePanel' type='button' title='展开/收起任务说明'><span aria-hidden='true'>›</span><b>任务</b></button>",
            "<aside class='sg-task-panel' aria-label='实验任务面板'>",
            "<div class='sg-task-head'><strong>ShopGuide-Pro 实验</strong><button type='button' class='sg-icon-btn' data-sg-action='togglePanel' title='收起'>‹</button></div>",
            "<div class='sg-task-summary'></div>",
            "<div class='sg-task-actions'><button class='sg-btn' data-sg-action='help'>说明</button><button class='sg-btn' data-sg-action='exportCsv'>CSV</button><button class='sg-btn' data-sg-action='exportJson'>JSON</button><button class='sg-btn' data-sg-action='newTask'>新任务</button></div>",
            "<div class='sg-guide-area'></div>",
            "</aside>",
            "<div class='sg-setup' role='dialog' aria-label='实验启动'>",
            "<div class='sg-setup-card'><h2>开始 ShopGuide-Pro 被试任务</h2><p>请填写被试编号并选择任务编号。系统会给出功能/价位需求，而不是直接告诉你商品名称。</p>",
            "<label>被试编号<input class='sg-setup-input' data-sg-setup='participantId' placeholder='例如 P01'></label>",
            "<div class='sg-task-choice' role='group' aria-label='任务选择'><button data-sg-task='T1' type='button'>T1 无辅助</button><button data-sg-task='T2' type='button'>T2 聊天式</button><button data-sg-task='T3' type='button'>T3 空间型</button></div>",
            "<div class='sg-setup-preview'>请选择任务。开始后会随机生成一个购物需求，找到符合需求的商品并加入购物车。</div>",
            "<button class='sg-btn sg-primary sg-start' data-sg-action='startTask' type='button'>生成需求并开始</button>",
            "</div></div>",
            "<div class='sg-demand-modal' role='dialog' aria-label='本轮任务'><div class='sg-demand-card'><div class='sg-demand-head'><strong>本轮任务</strong><button class='sg-icon-btn' data-sg-action='demandStart' type='button' title='开始'>x</button></div><div class='sg-demand-body'></div><button class='sg-btn sg-primary sg-demand-go' data-sg-action='demandStart' type='button'>开始寻找</button></div></div>",
            "<div class='sg-help' role='dialog' aria-label='测试说明'><div class='sg-help-box'><div class='sg-help-head'><strong>被试测试说明</strong><button class='sg-icon-btn' data-sg-action='helpClose' type='button' title='关闭'>x</button></div><div class='sg-help-body'></div></div></div>",
            "<div class='sg-survey' role='dialog' aria-label='本轮主观评价'><div class='sg-survey-card'><div class='sg-survey-head'><strong>本轮主观评价</strong><button class='sg-icon-btn' data-sg-action='surveyClose' type='button' title='关闭'>x</button></div><div class='sg-survey-body'><p>请按 1-7 分评价本轮体验。</p><label>寻找容易度 <input data-sg-survey='ease' type='range' min='1' max='7' value='4'><span data-sg-survey-value='ease'>4</span></label><label>最终选择信心 <input data-sg-survey='confidence' type='range' min='1' max='7' value='4'><span data-sg-survey-value='confidence'>4</span></label><label>任务负荷程度 <input data-sg-survey='workload' type='range' min='1' max='7' value='4'><span data-sg-survey-value='workload'>4</span></label><label>辅助方式有用性 <input data-sg-survey='usefulness' type='range' min='1' max='7' value='4'><span data-sg-survey-value='usefulness'>4</span></label><label>系统推荐可信度 <input data-sg-survey='trust' type='range' min='1' max='7' value='4'><span data-sg-survey-value='trust'>4</span></label></div><button class='sg-btn sg-primary sg-survey-submit' data-sg-action='surveySubmit' type='button'>提交评价</button></div></div>",
            "<div class='sg-classic-widget' aria-label='聊天式导购" + CLASSIC_ASSISTANT_NAME + "'><button class='sg-classic-fab' data-sg-action='classicToggle' type='button'>" + CLASSIC_ASSISTANT_NAME + "</button><section class='sg-classic-panel'><div class='sg-assistant-head'><strong>" + CLASSIC_ASSISTANT_NAME + "</strong><div class='sg-assistant-tools'><button class='sg-icon-btn' data-sg-action='assistantExpand' type='button' title='放大/还原'>□</button><button class='sg-icon-btn' data-sg-action='classicClose' type='button' title='关闭'>x</button></div></div><div class='sg-chat sg-classic-chat'></div><div class='sg-compose'><input class='sg-query' data-sg-classic-input placeholder='从任务面板复制统一提示词后粘贴'><button class='sg-btn sg-primary' data-sg-action='classicSend' type='button'>发送</button></div><button class='sg-btn sg-full' data-sg-action='chatHint' type='button'>获取文字筛选建议</button></section></div>",
            "<div class='sg-avatar-widget' aria-label='空间型导购" + SPATIAL_ASSISTANT_NAME + "'><button class='sg-avatar-fab' data-sg-action='avatarToggle' type='button'><span class='sg-avatar-orbit' aria-hidden='true'><span class='sg-avatar-person'><span></span><i></i></span></span><b>" + SPATIAL_ASSISTANT_NAME + "</b></button><section class='sg-avatar-panel'><div class='sg-assistant-head'><strong>" + SPATIAL_ASSISTANT_NAME + "</strong><div class='sg-assistant-tools'><button class='sg-icon-btn' data-sg-action='assistantExpand' type='button' title='放大/还原'>□</button><button class='sg-icon-btn' data-sg-action='avatarClose' type='button' title='关闭'>x</button></div></div><div class='sg-chat sg-avatar-chat'></div><div class='sg-compose'><input class='sg-query' data-sg-avatar-input placeholder='从任务面板复制统一提示词后粘贴'><button class='sg-btn sg-primary' data-sg-action='avatarSend' type='button'>发送</button></div></section></div>",
            "<div class='sg-avatar-walker' aria-hidden='true'><span class='sg-avatar-orbit'><span class='sg-avatar-person'><span></span><i></i></span></span></div>",
            "<div class='sg-spotlight' aria-hidden='true'><div class='sg-spotlight-shade'></div><div class='sg-spotlight-box'><strong></strong><p></p><div><button class='sg-btn sg-primary' data-sg-action='spotPrimary' type='button'>下一步</button><button class='sg-btn' data-sg-action='spotNext' type='button' hidden>下一个</button><button class='sg-btn' data-sg-action='spotClose' type='button'>关闭</button></div></div></div>",
            "<div class='sg-toast' hidden></div>"
        ].join("");
        document.body.appendChild(root);
        bindRoot(root);
        renderHelp();
        removeLegacyTestBars();
        if (shouldClearSessionForPlainEntry()) {
            clearSession();
        }
        prefillParticipantId(false);
        loadProducts().then(function (products) {
            refreshSessionCandidatesIfNeeded(products);
            renderFromSession();
            var session = getSession();
            if (!session) {
                showSetup();
            } else if (session.taskPromptPending && !session.completed) {
                showDemandModal(session);
            }
        });
    }

    function removeLegacyTestBars() {
        document.body.classList.remove("sg-has-testbar");
        Array.prototype.slice.call(document.querySelectorAll(".sg-testbar, [data-sg-testbar='true']")).forEach(function (node) {
            if (node && node.parentNode) node.parentNode.removeChild(node);
        });
    }

    function setParticipantInputs(value) {
        Array.prototype.slice.call(document.querySelectorAll("[data-sg-top='participantId'], [data-sg-setup='participantId']")).forEach(function (input) {
            if (!input) return;
            input.placeholder = value ? "建议 " + value : "例如 P01";
            if (!sanitize(input.value)) input.value = value || "";
        });
    }

    function participantSuggestionPath(participantId) {
        var id = sanitize(participantId);
        return id ? "shopguide/suggest-participant?participantId=" + encodeURIComponent(id) : "shopguide/suggest-participant";
    }

    function requestParticipantSuggestion(participantId) {
        return apiJson(participantSuggestionPath(participantId)).then(function (payload) {
            var data = payload && (payload.data || payload.map || payload);
            participantSuggestionData = data || null;
            renderParticipantSuggestion(participantSuggestionData);
            return participantSuggestionData;
        });
    }

    function renderParticipantSuggestion(data) {
        var node = document.querySelector("[data-sg-top='orderSuggestion']");
        if (!node) return;
        if (!data) {
            node.innerHTML = "<p>暂时没有读取到顺序建议，请稍后再试。</p>";
            return;
        }
        var order = Array.isArray(data.recommendedOrder) ? data.recommendedOrder : [];
        var completed = Array.isArray(data.completedTasks) ? data.completedTasks : [];
        var nextTask = sanitize(data.nextTask);
        var orderLabel = sanitize(data.recommendedOrderLabel) || order.join(" → ");
        var chips = order.map(function (task) {
            var classes = ["sg-order-chip"];
            if (completed.indexOf(task) >= 0) classes.push("sg-done");
            if (nextTask === task) classes.push("sg-next");
            return "<button type='button' class='" + classes.join(" ") + "' data-sg-task='" + escapeHtml(task) + "'>" + escapeHtml(task) + "</button>";
        }).join("");
        var stats = Array.isArray(data.orderStats) ? data.orderStats : [];
        var compactStats = stats.map(function (row) {
            var label = sanitize(row.label);
            var count = row.count == null ? 0 : row.count;
            return "<span" + (row.recommended ? " class='sg-current'" : "") + ">" + escapeHtml(label) + "：" + escapeHtml(count) + "</span>";
        }).join("");
        var status;
        if (data.participantComplete) {
            status = "该编号已完成 T1/T2/T3，建议换下一位被试编号。";
        } else if (nextTask) {
            status = "当前建议先做 " + nextTask + "，后续按完整顺序继续。";
        } else {
            status = "请选择一个任务开始。";
        }
        node.innerHTML = [
            "<div class='sg-order-title'>推荐顺序 <strong>" + escapeHtml(orderLabel) + "</strong></div>",
            "<div class='sg-order-chips'>" + chips + "</div>",
            "<p>" + escapeHtml(status) + "</p>",
            "<details><summary>6 种顺序完成数</summary><div class='sg-order-stats'>" + compactStats + "</div></details>"
        ].join("");
    }

    function updateParticipantSuggestionForInput() {
        var input = document.querySelector("[data-sg-top='participantId']");
        var participantId = sanitize(input && input.value);
        var tip = document.querySelector("[data-sg-top='suggestion']");
        if (tip) tip.textContent = participantId ? "正在读取 " + participantId + " 的实验进度与顺序建议..." : "正在根据已保存实验数据生成未使用编号...";
        return requestParticipantSuggestion(participantId).then(function (data) {
            var nextId = sanitize(data && data.participantId) || "P01";
            var newId = sanitize(data && data.suggestedNewParticipantId);
            if (!participantId) {
                suggestedParticipantId = nextId;
                setParticipantInputs(suggestedParticipantId);
            }
            if (tip) {
                if (data && data.participantComplete && newId) {
                    tip.textContent = participantId + " 已完成三项任务；下一位建议使用 " + newId + "。";
                } else {
                    tip.textContent = "建议编号 " + (participantId || nextId) + "；请按下方拉丁方顺序执行任务。";
                }
            }
            return participantId || nextId;
        });
    }

    function prefillParticipantId(force) {
        var session = getSession();
        if (session && session.participantId) {
            setParticipantInputs(session.participantId);
            requestParticipantSuggestion(session.participantId);
            return Promise.resolve(session.participantId);
        }
        var input = document.querySelector("[data-sg-top='participantId']");
        if (!force && input && sanitize(input.value)) {
            return updateParticipantSuggestionForInput();
        }
        if (!force && suggestedParticipantId) {
            setParticipantInputs(suggestedParticipantId);
            requestParticipantSuggestion(suggestedParticipantId);
            return Promise.resolve(suggestedParticipantId);
        }
        var tip = document.querySelector("[data-sg-top='suggestion']");
        if (tip) tip.textContent = "正在根据已保存实验数据生成未使用编号...";
        participantSuggestionPromise = requestParticipantSuggestion("").then(function (data) {
            suggestedParticipantId = sanitize(data && data.participantId) || "P01";
            setParticipantInputs(suggestedParticipantId);
            if (tip) tip.textContent = "建议使用 " + suggestedParticipantId + "；请按下方拉丁方顺序执行任务。";
            return suggestedParticipantId;
        });
        return participantSuggestionPromise;
    }

    function bindRoot(root) {
        var selectedTask = "";
        function applyTaskSelection(task) {
            selectedTask = task;
            Array.prototype.slice.call(root.querySelectorAll("[data-sg-task]")).forEach(function (button) {
                button.classList.toggle("sg-active", button.getAttribute("data-sg-task") === selectedTask);
            });
            var preview = root.querySelector(".sg-setup-preview");
            if (preview) preview.textContent = taskMeta(task).title + "：" + taskMeta(task).brief;
        }
        root.addEventListener("click", function (event) {
            var taskNode = event.target.closest && event.target.closest("[data-sg-task]");
            var task = taskNode ? taskNode.getAttribute("data-sg-task") : "";
            if (task) {
                applyTaskSelection(task);
                return;
            }
            var actionNode = event.target.closest && event.target.closest("[data-sg-action]");
            var action = actionNode ? actionNode.getAttribute("data-sg-action") : "";
            if (!action) return;
            if (action === "startTask") startTask(selectedTask);
            if (action === "accountToggle") toggleAccountPanel();
            if (action === "accountClose") closeAccountPanel();
            if (action === "demandStart") hideDemandModal();
            if (action === "surveyClose") hidePostTaskSurvey();
            if (action === "surveySubmit") submitPostTaskSurvey();
            if (action === "togglePanel") togglePanel();
            if (action === "help") showHelp();
            if (action === "helpClose") hideHelp();
            if (action === "newTask") {
                var previousSession = getSession();
                var previousParticipantId = sanitize(previousSession && previousSession.participantId);
                clearSession();
                selectedTask = "";
                Array.prototype.slice.call(root.querySelectorAll("[data-sg-task]")).forEach(function (button) {
                    button.classList.remove("sg-active");
                });
                var preview = root.querySelector(".sg-setup-preview");
                if (preview) preview.textContent = "请先选择 T1、T2 或 T3，再生成任务。";
                showSetup();
                if (previousParticipantId) {
                    setParticipantInputs(previousParticipantId);
                    requestParticipantSuggestion(previousParticipantId).then(function (data) {
                        if (data && data.participantComplete && sanitize(data.suggestedNewParticipantId)) {
                            suggestedParticipantId = sanitize(data.suggestedNewParticipantId);
                            Array.prototype.slice.call(root.querySelectorAll("[data-sg-top='participantId'], [data-sg-setup='participantId']")).forEach(function (input) {
                                if (input) input.value = suggestedParticipantId;
                            });
                            requestParticipantSuggestion(suggestedParticipantId);
                        }
                    });
                } else {
                    prefillParticipantId(true);
                }
                renderFromSession();
            }
            if (action === "exportCsv") exportLogs("csv");
            if (action === "exportJson") exportLogs("json");
            if (action === "copyPrompt") copyStandardPrompt();
            if (action === "chatHint") chatHint();
            if (action === "classicToggle") toggleClassicAssistant();
            if (action === "classicClose") closeClassicAssistant();
            if (action === "classicSend") sendClassicMessage();
            if (action === "avatarToggle") toggleAvatarAssistant();
            if (action === "avatarClose") closeAvatarAssistant();
            if (action === "avatarSend") sendAvatarMessage();
            if (action === "assistantExpand") toggleAssistantExpand();
            if (action === "spotPrimary" && activeSpotlight && activeSpotlight.onPrimary) activeSpotlight.onPrimary();
            if (action === "spotNext" && activeSpotlight && activeSpotlight.onNext) activeSpotlight.onNext();
            if (action === "spotClose") removeSpotlight();
        });
        root.addEventListener("input", function (event) {
            var slider = event.target.closest && event.target.closest("[data-sg-survey]");
            if (!slider) return;
            var key = slider.getAttribute("data-sg-survey");
            var value = root.querySelector("[data-sg-survey-value='" + key + "']");
            if (value) value.textContent = slider.value;
        });
        root.addEventListener("keydown", function (event) {
            if (event.key !== "Enter") return;
            if (event.target.matches("[data-sg-classic-input]")) sendClassicMessage();
            if (event.target.matches("[data-sg-avatar-input]")) sendAvatarMessage();
        });
        root.addEventListener("change", function (event) {
            if (event.target.matches("[data-sg-top='participantId']")) {
                updateParticipantSuggestionForInput();
            }
        });
        var preview = root.querySelector(".sg-setup-preview");
        if (preview) preview.textContent = "请先选择 T1、T2 或 T3，再生成任务。";
    }

    function showSetup() {
        var root = document.getElementById("shopguide-root");
        root.classList.remove("sg-setup-open");
        root.classList.remove("sg-panel-open");
        root.classList.add("sg-account-open");
        prefillParticipantId(false);
        var input = root.querySelector("[data-sg-top='participantId']");
        if (input) input.focus();
    }

    function hideSetup() {
        document.getElementById("shopguide-root").classList.remove("sg-setup-open", "sg-account-open");
    }

    function toggleAccountPanel() {
        var root = document.getElementById("shopguide-root");
        root.classList.toggle("sg-account-open");
        if (root.classList.contains("sg-account-open")) {
            prefillParticipantId(false);
            var input = root.querySelector("[data-sg-top='participantId']");
            if (input) input.focus();
        }
    }

    function closeAccountPanel() {
        document.getElementById("shopguide-root").classList.remove("sg-account-open");
    }

    function toggleAssistantExpand() {
        var root = document.getElementById("shopguide-root");
        if (!root) return;
        root.classList.toggle("sg-assistant-expanded");
        logEvent("assistant_expand", { expanded: root.classList.contains("sg-assistant-expanded") });
    }

    function togglePanel() {
        var root = document.getElementById("shopguide-root");
        root.classList.toggle("sg-panel-open");
        setSettings({ panelOpen: root.classList.contains("sg-panel-open") });
    }

    function openPanel() {
        document.getElementById("shopguide-root").classList.add("sg-panel-open");
        setSettings({ panelOpen: true });
    }

    function startTask(taskId) {
        taskId = sanitize(taskId).toUpperCase();
        if (!TASKS[taskId]) {
            var root = document.getElementById("shopguide-root");
            if (root) {
                root.classList.add("sg-account-open");
                var status = root.querySelector("[data-sg-top='status']");
                if (status) status.textContent = "请先选择 T1、T2 或 T3，再生成任务";
            }
            showToast("请先选择任务类型：T1、T2 或 T3。");
            logEvent("task_start_blocked", { reason: "missing_task" });
            return;
        }
        var input = document.querySelector("[data-sg-top='participantId']") || document.querySelector("[data-sg-setup='participantId']");
        var participantId = sanitize(input && input.value) || suggestedParticipantId || "P01";
        setParticipantInputs(participantId);
        loadProducts().then(function (products) {
            var assignment = chooseNeedAndTarget(products, taskId, participantId);
            rememberNeed(assignment.need.id);
            rememberParticipantNeed(participantId, taskId, assignment.need);
            var session = {
                sessionId: makeId("session"),
                roundId: participantId + "-" + taskId + "-" + Date.now(),
                participantId: participantId,
                taskId: taskId,
                startedAt: new Date().toISOString(),
                startedAtMs: Date.now(),
                completed: false,
                failureCount: 0,
                need: assignment.need,
                assignedKind: assignment.need.kind,
                taskKindPlan: participantKindPlan(participantId),
                target: assignment.target,
                targetRank: assignment.targetRank,
                targetScore: assignment.targetScore,
                acceptedCandidates: assignment.acceptedCandidates,
                acceptedCandidateIds: assignment.acceptedCandidateIds,
                evaluationCandidates: assignment.evaluationCandidates,
                evaluationCandidateIds: assignment.evaluationCandidateIds,
                candidates: assignment.candidates,
                recommendedOrder: participantSuggestionData && participantSuggestionData.recommendedOrder,
                recommendedOrderKey: participantSuggestionData && participantSuggestionData.recommendedOrderKey,
                taskPromptPending: true
            };
            setSession(session);
            setSettings({ panelOpen: false });
            writeJson(LOG_KEY, []);
            hideSetup();
            renderFromSession();
            logEvent("task_start", {
                need: assignment.need,
                target: assignment.target,
                targetRank: assignment.targetRank,
                targetScore: assignment.targetScore,
                acceptedCandidates: assignment.acceptedCandidates,
                acceptedCandidateIds: assignment.acceptedCandidateIds,
                evaluationCandidates: assignment.evaluationCandidates,
                evaluationCandidateIds: assignment.evaluationCandidateIds,
                candidateIds: assignment.candidates.map(function (item) { return item.id; }),
                assignedKind: assignment.need.kind,
                taskKindPlan: session.taskKindPlan || {},
                recommendedOrder: session.recommendedOrder || [],
                recommendedOrderKey: session.recommendedOrderKey || ""
            });
            redirectToIndexForTask(session);
        });
    }

    function redirectToIndexForTask(session) {
        var url = pageUrl("index?sgTask=" + encodeURIComponent(session.taskId) + "&sgRound=" + encodeURIComponent(session.roundId) + "&reload=" + Date.now());
        window.setTimeout(function () {
            window.location.href = url;
        }, 120);
    }

    function renderFromSession() {
        var root = document.getElementById("shopguide-root");
        var session = getSession();
        root.classList.remove("sg-condition-control", "sg-condition-baseline", "sg-condition-spatial");
        renderTopBar(session);
        if (!session) {
            root.classList.remove("sg-panel-open");
            root.querySelector(".sg-task-summary").innerHTML = "<p>尚未开始任务。请先填写被试编号并选择 T1/T2/T3。</p>";
            root.querySelector(".sg-guide-area").innerHTML = "";
            closeClassicAssistant();
            closeAvatarAssistant();
            updateLogCount();
            return;
        }
        if (getSettings().panelOpen === true) {
            root.classList.add("sg-panel-open");
        } else {
            root.classList.remove("sg-panel-open");
        }
        var meta = taskMeta(session.taskId);
        root.classList.add("sg-condition-" + meta.condition);
        var need = session.need || NEEDS[0];
        root.querySelector(".sg-task-summary").innerHTML = [
            "<div class='sg-task-badge'>" + escapeHtml(meta.badge) + "</div>",
            "<p><b>被试：</b>" + escapeHtml(session.participantId) + "　<b>任务：</b>" + escapeHtml(session.taskId) + "</p>",
            "<p class='sg-demand'><b>本轮需求：</b>" + need.description + "</p>",
            criteriaHtml(need),
            standardPromptHtml(session, meta),
            "<p><b>尝试机会：</b>" + Math.max(0, MAX_ATTEMPTS - Number(session.failureCount || 0)) + " / " + MAX_ATTEMPTS + " 次剩余。选错 3 次后本轮会以失败结束。</p>",
            "<p><b>完成标准：</b>找到你认为最合适的商品，进入详情页并点击“加入购物车”。系统会记录它是否落在高匹配候选组内，以及是否为候选组中综合排序最高的商品。</p>",
            session.completed ? (session.failed ? "<p class='sg-error'>本轮任务已失败结束。请提交主观评价。</p>" : "<p class='sg-success'>本轮任务已完成。请提交主观评价或导出 CSV。</p>") : ""
        ].join("");
        renderGuideArea(meta, need);
        renderAssistants(meta, need, session);
        collapseAssistantsOnActionPage(meta);
        updateLogCount();
    }

    function criteriaHtml(need) {
        if (!need || !need.criteria || !need.criteria.length) return "";
        return "<div class='sg-criteria'>" + need.criteria.map(function (item) {
            return "<span>" + escapeHtml(item) + "</span>";
        }).join("") + "</div>";
    }

    function renderTopBar(session) {
        var root = document.getElementById("shopguide-root");
        if (!root) return;
        var status = root.querySelector("[data-sg-top='status']");
        var avatar = root.querySelector("[data-sg-avatar-initial]");
        Array.prototype.slice.call(root.querySelectorAll(".sg-account-tasks [data-sg-task]")).forEach(function (button) {
            button.classList.remove("sg-active");
        });
        if (avatar) {
            var name = session && session.participantId ? session.participantId : "P";
            avatar.textContent = sanitize(name).charAt(0).toUpperCase() || "P";
        }
        if (!status) return;
        if (!session) {
            status.textContent = "输入编号并选择 T1-T3";
            return;
        }
        var meta = taskMeta(session.taskId);
        status.textContent = session.participantId + " / " + session.taskId + " / " + meta.badge + (session.completed ? " / 已完成" : " / 进行中");
    }

    function renderGuideArea(meta, need) {
        var area = document.querySelector("#shopguide-root .sg-guide-area");
        if (meta.condition === "control") {
            area.innerHTML = "<div class='sg-guide-muted'>本轮是无辅助条件。导购推荐、空间标注和自动指引均关闭，只记录你的自然寻找过程。</div>";
            return;
        }
        if (meta.condition === "baseline") {
            area.innerHTML = "<div class='sg-guide-muted'>本轮使用右下角“" + CLASSIC_ASSISTANT_NAME + "”聊天浮窗。它只给文字搜索建议，不会替你点击或高亮页面。</div>";
            return;
        }
        area.innerHTML = "<div class='sg-guide-muted'>本轮使用右下角动态人偶“" + SPATIAL_ASSISTANT_NAME + "”。点击人偶对话后，它会用聚光灯遮罩连续定位候选商品，直到进入详情并完成加入购物车。</div>";
    }

    function chatSelector(channel) {
        if (channel === "classic") return "#shopguide-root .sg-classic-chat";
        if (channel === "avatar") return "#shopguide-root .sg-avatar-chat";
        return "#shopguide-root .sg-chat";
    }

    function activeChatChannel() {
        var session = getSession();
        var meta = taskMeta(session && session.taskId);
        return meta.condition === "spatial" ? "avatar" : "classic";
    }

    function appendChat(text, kind, channel, options) {
        var chat = document.querySelector(chatSelector(channel || activeChatChannel()));
        if (!chat) return null;
        var message = document.createElement("div");
        message.className = "sg-msg " + (kind === "user" ? "sg-user" : "sg-ai");
        message.textContent = text;
        chat.appendChild(message);
        chat.scrollTop = chat.scrollHeight;
        if (!options || options.persist !== false) {
            saveChatMessage(channel || activeChatChannel(), kind, text, false);
        }
        return message;
    }

    function appendChatHtml(html, kind, channel, options) {
        var chat = document.querySelector(chatSelector(channel || activeChatChannel()));
        if (!chat) return null;
        var message = document.createElement("div");
        message.className = "sg-msg sg-rich " + (kind === "user" ? "sg-user" : "sg-ai");
        message.innerHTML = html;
        chat.appendChild(message);
        chat.scrollTop = chat.scrollHeight;
        if (!options || options.persist !== false) {
            saveChatMessage(channel || activeChatChannel(), kind, html, true);
        }
        return message;
    }

    function setChatIntro(channel, session, html) {
        var chat = document.querySelector(chatSelector(channel));
        if (!chat) return;
        var token = session.startedAt + ":" + session.taskId + ":" + (session.need && session.need.id);
        if (chat.getAttribute("data-sg-session") === token) return;
        chat.setAttribute("data-sg-session", token);
        chat.innerHTML = html;
        restoreChatMessages(channel, session, chat);
    }

    function renderAssistants(meta, need, session) {
        var restoreOpen = currentPage() !== "detail" && currentPage() !== "cart";
        if (meta.condition === "baseline") {
            setChatIntro("classic", session, "<div class='sg-msg sg-ai'>我是" + CLASSIC_ASSISTANT_NAME + "。本轮我只提供文字建议：搜索什么词、怎么筛选、怎么比较，不会高亮或替你操作页面。</div><div class='sg-msg sg-ai'>任务条件：" + need.description + "</div>");
            closeAvatarAssistant();
            if (restoreOpen && hasChatHistory("classic", session)) openClassicAssistant();
            return;
        }
        if (meta.condition === "spatial") {
            setChatIntro("avatar", session, "<div class='sg-msg sg-ai'>我是" + SPATIAL_ASSISTANT_NAME + "。告诉我你更看重什么，我会把候选缩小成同一品类的一组商品，并在页面上移动定位、框选和解释。</div>");
            closeClassicAssistant();
            if (restoreOpen && hasChatHistory("avatar", session)) openAvatarAssistant();
            return;
        }
        closeClassicAssistant();
        closeAvatarAssistant();
    }

    function chatHint(channel) {
        var session = getSession();
        if (!session || !session.need) return;
        var need = session.need;
        var targetChannel = channel || activeChatChannel();
        var keyTerms = need.terms.slice(0, 5).join(" / ");
        appendChat("建议先搜索：" + need.query, "ai", targetChannel);
        appendChat("筛选时先排除超过 " + need.maxPrice + " 元的商品，再比较商品名和简介是否真的匹配功能场景。", "ai", targetChannel);
        appendChat("还要看评分、评论量、好评率、配送速度和售后风险。可重点比较含有这些关键词的商品：" + keyTerms + "。", "ai", targetChannel);
        logEvent("chat_hint", { query: need.query, channel: targetChannel });
    }

    function showDemandModal(session) {
        var root = document.getElementById("shopguide-root");
        var body = root.querySelector(".sg-demand-body");
        var meta = taskMeta(session.taskId);
        body.innerHTML = [
            "<p><b>被试：</b>" + escapeHtml(session.participantId) + "　<b>任务条件：</b>" + escapeHtml(meta.title) + "</p>",
            "<p class='sg-demand-main'>请在本轮找到：<span>" + session.need.description + "</span></p>",
            criteriaHtml(session.need),
            "<p>系统会用多维评分模型为本轮推理出一组高匹配候选，但不会把任务简化成唯一商品名。找到你认为最合适的商品后，进入详情页点击“加入购物车”。</p>",
            "<p class='sg-demand-tip'>" + escapeHtml(meta.brief) + "</p>"
        ].join("");
        root.classList.add("sg-demand-open");
    }

    function hideDemandModal() {
        var root = document.getElementById("shopguide-root");
        if (!root.classList.contains("sg-demand-open")) return;
        root.classList.remove("sg-demand-open");
        var session = getSession();
        var meta = taskMeta(session && session.taskId);
        if (session) {
            session.taskPromptPending = false;
            setSession(session);
        }
        logEvent("demand_ack");
        if (currentPage() === "detail" || currentPage() === "cart") {
            collapseAssistantsOnActionPage(meta);
            return;
        }
        if (meta.condition === "baseline") {
            openClassicAssistant();
        }
        if (meta.condition === "spatial") {
            openAvatarAssistant();
        }
    }

    function toggleClassicAssistant() {
        var session = getSession();
        if (taskMeta(session && session.taskId).condition !== "baseline") return;
        var root = document.getElementById("shopguide-root");
        root.classList.toggle("sg-classic-open");
        if (root.classList.contains("sg-classic-open")) {
            logEvent("classic_open");
        }
    }

    function openClassicAssistant() {
        var session = getSession();
        if (taskMeta(session && session.taskId).condition !== "baseline") return;
        document.getElementById("shopguide-root").classList.add("sg-classic-open");
    }

    function closeClassicAssistant() {
        var root = document.getElementById("shopguide-root");
        if (root) root.classList.remove("sg-classic-open");
    }

    function sendClassicMessage() {
        var input = document.querySelector("#shopguide-root [data-sg-classic-input]");
        var session = getSession();
        var text = sanitize(input && input.value);
        if (!text) {
            showToast("请先从任务面板复制统一助手提示词并粘贴到聊天框。");
            logEvent("assistant_empty_submit", { channel: "classic" });
            return;
        }
        appendChat(text, "user", "classic");
        if (input) input.value = "";
        var thinkingNode = appendChat("正在综合当前商城候选和你的偏好，请稍等...", "ai", "classic", { persist: false });
        logEvent("classic_message", { text: text });
        requestAssistantChat(session, "classic", text).then(function (result) {
            if (thinkingNode && thinkingNode.parentNode) thinkingNode.parentNode.removeChild(thinkingNode);
            var message = assistantMessageText(result);
            var provider = assistantProvider(result);
            appendChatHtml(classicRecommendationHtml(session, message, provider), "ai", "classic");
            logEvent("classic_ai_reply", { provider: provider || "unknown", hasMessage: !!message, candidates: candidateIds(session) });
        });
    }

    function toggleAvatarAssistant() {
        var session = getSession();
        if (taskMeta(session && session.taskId).condition !== "spatial") return;
        var root = document.getElementById("shopguide-root");
        root.classList.toggle("sg-avatar-open");
        if (root.classList.contains("sg-avatar-open")) {
            logEvent("avatar_open");
        }
    }

    function openAvatarAssistant() {
        var session = getSession();
        if (taskMeta(session && session.taskId).condition !== "spatial") return;
        document.getElementById("shopguide-root").classList.add("sg-avatar-open");
    }

    function closeAvatarAssistant() {
        var root = document.getElementById("shopguide-root");
        if (root) root.classList.remove("sg-avatar-open");
    }

    function collapseAssistantsOnActionPage(meta) {
        if (currentPage() !== "cart" && currentPage() !== "detail") return;
        if (meta && (meta.condition === "baseline" || meta.condition === "spatial")) {
            closeClassicAssistant();
            closeAvatarAssistant();
            var root = document.getElementById("shopguide-root");
            if (root) root.classList.remove("sg-assistant-expanded");
        }
    }

    function sendAvatarMessage() {
        var input = document.querySelector("#shopguide-root [data-sg-avatar-input]");
        var session = getSession();
        var text = sanitize(input && input.value);
        if (!text) {
            showToast("请先从任务面板复制统一助手提示词并粘贴到聊天框。");
            logEvent("assistant_empty_submit", { channel: "avatar" });
            return;
        }
        appendChat(text, "user", "avatar");
        if (input) input.value = "";
        var thinkingNode = appendChat("正在思考你的偏好，并整理可比较的候选...", "ai", "avatar", { persist: false });
        logEvent("avatar_message", { text: text });
        loadProducts().then(function (products) {
            var updated = updateSpatialCandidatesFromPreference(session, products, text);
            var latest = getSession() || session;
            var localThinking = updated
                ? "偏好模型已更新：本轮优先考虑 " + preferenceSummary(latest.preferenceWeights) + "。"
                : "当前商品池不足以重排候选，我会按任务默认约束继续引导。";
            if (thinkingNode && thinkingNode.parentNode) thinkingNode.parentNode.removeChild(thinkingNode);
            appendChat(localThinking + " 接下来我会先找候选集合，再移动到页面目标区域逐步框选。", "ai", "avatar");
            requestAssistantChat(latest, "spatial", text).then(function (result) {
                var message = assistantMessageText(result);
                if (message) appendChat(message, "ai", "avatar");
                window.setTimeout(startSpatialGuide, 650);
            });
        });
    }

    function renderHelp() {
        var body = document.querySelector("#shopguide-root .sg-help-body");
        body.innerHTML = [
            "<p>本实验比较三种找商品方式。任务不是直接找某个商品名，而是根据 <strong>功能/场景/价位需求</strong> 找到最合适的商品。</p>",
            "<ol>",
            "<li>进入页面后先填写被试编号，例如 P01。</li>",
            "<li>选择任务：T1=无辅助，T2=聊天式导购，T3=空间型导购。</li>",
            "<li>系统会生成一条加粗的购物需求，包含预算、场景、评分、评论量、好评率和配送要求。</li>",
            "<li>找到合适商品后进入详情页，点击“加入购物车”。</li>",
            "<li>每轮完成后点击 CSV 导出日志，再点“新任务”开始下一轮。</li>",
            "</ol>",
            "<p>T1 不提供辅助；T2 使用“" + CLASSIC_ASSISTANT_NAME + "”只给文字建议；T3 使用“" + SPATIAL_ASSISTANT_NAME + "”通过聚光灯连续引导。</p>"
        ].join("");
    }

    function showHelp() {
        document.querySelector("#shopguide-root .sg-help").classList.add("sg-help-open");
        logEvent("help_open");
    }

    function hideHelp() {
        document.querySelector("#shopguide-root .sg-help").classList.remove("sg-help-open");
    }

    function startSpatialGuide() {
        var session = getSession();
        if (!session || !session.need) return;
        if (taskMeta(session.taskId).condition !== "spatial") return;
        document.getElementById("shopguide-root").classList.add("sg-avatar-guiding");
        logEvent("spatial_guide_start", { page: currentPage(), needId: session.need.id, acceptedCandidateIds: candidateIds(session) });
        if (currentPage() === "detail") {
            guideDetailPage(session);
            return;
        }
        if (currentPage() === "search") {
            guideSearchPage(session);
            return;
        }
        guideIndexPage(session);
    }

    function guideIndexPage(session) {
        var searchInput = document.querySelector("#keyword") || document.querySelector(".search input");
        if (!searchInput) {
            navigateToSearch(session.need);
            return;
        }
        showSpotlight(searchInput, "第 1 步：把需求转成搜索", "本轮需求不是商品名。空间导购会先搜索一组功能/价位关键词，让结果页出现多个相关候选。", "自动搜索相关商品", function () {
            searchInput.value = session.need.query;
            logEvent("spatial_step_search", { query: searchInput.value });
            navigateToSearch(session.need);
        });
    }

    function guideSearchPage(session) {
        enhanceProductCards();
        markRecommendedCandidates(session);
        appendCandidateRecommendation(session);
        if (session.searchGuideStage !== "candidate_overview") {
            session.searchGuideStage = "candidate_overview";
            setSession(session);
            var list = document.querySelector(".goods_item") || document.body;
            showSpotlight(list, "第 2 步：先看大候选集合", "这里有接近 100 个候选。因为本轮检索词已经较有针对性，高匹配候选会在靠前区域成组出现，仍需要比较价格、评分、评论量、配送和风险。", "继续定位候选组", function () {
                logEvent("spatial_step_candidate_overview", { acceptedCandidateIds: candidateIds(session) });
                window.setTimeout(function () { guideSearchPage(getSession() || session); }, 300);
            });
            return;
        }
        var candidateEntries = rankedCandidateNodesInDom(session);
        if (candidateEntries.length) {
            guideCandidateCarousel(session, candidateEntries, Number(session.spatialCandidateIndex || 0));
            return;
        }
        var list = document.querySelector(".goods_item") || document.body;
        showSpotlight(list, "第 3 步：结果页候选很多", "当前页展示了相关商品。系统将打开候选组中的一个商品详情页，便于继续完成任务。", "打开候选详情", function () {
            var first = primaryCandidate(session);
            logEvent("spatial_step_detail_fallback", { productId: first ? first.id : "", acceptedCandidateIds: candidateIds(session) });
            if (first) window.location.href = pageUrl("goods/detail/" + first.id);
        });
    }

    function guideCandidateCarousel(session, entries, index) {
        entries = (entries || []).filter(Boolean);
        if (!entries.length) return;
        index = Math.max(0, Math.min(Number(index || 0), entries.length - 1));
        var entry = entries[index];
        var candidate = entry.candidate || {};
        session.spatialCandidateIndex = index;
        setSession(session);
        showClusterSpotlight([entry.node],
            "第 3 步：候选 " + (index + 1) + " / " + entries.length,
            "当前框选的是「" + (candidate.name || entry.node.getAttribute("data-sg-product-name") || "推荐商品") + "」。这是按预算、功能语义、评分评论、好评率、配送和风险综合排序后的候选之一；你可以点“下一个候选”继续查看，也可以进入详情核对卖方/SKU 差异。",
            "进入这个详情",
            function () {
                logEvent("spatial_step_open_detail", {
                    productId: entry.node.getAttribute("data-sg-product-id"),
                    candidateRank: candidate.rank || "",
                    candidateIndex: index + 1,
                    acceptedCandidateIds: candidateIds(session)
                });
                openProductDetailFromNode(entry.node);
            },
            entries.length > 1 ? "下一个候选" : "",
            entries.length > 1 ? function () {
                var nextIndex = (index + 1) % entries.length;
                logEvent("spatial_step_next_candidate", {
                    fromIndex: index + 1,
                    toIndex: nextIndex + 1,
                    acceptedCandidateIds: candidateIds(session)
                });
                guideCandidateCarousel(getSession() || session, rankedCandidateNodesInDom(getSession() || session), nextIndex);
            } : null);
    }

    function guideDetailPage(session) {
        var detail = document.querySelector("[data-sg-detail='true']");
        var currentId = detail ? detail.getAttribute("data-sg-product-id") : "";
        var matchedCandidate = candidateById(session, currentId);
        if (!matchedCandidate) {
            showSpotlight(document.querySelector("#keyword") || document.body, "你正在查看一个非候选商品", "它会被记录，但目前不在系统推理出的高匹配候选组里。你可以继续比较，或返回结果页查看候选组。", "返回候选组", function () {
                navigateToSearch(session.need);
            });
            return;
        }
        enhanceProductCards();
        if (session.detailGuideStage !== "metrics_reviewed") {
            session.detailGuideStage = "metrics_reviewed";
            setSession(session);
            var metrics = document.querySelector(".sg-detail-metrics") || document.querySelector("[data-sg-metrics='true']");
            showSpotlight(metrics || detail, "第 4 步：核对多维决策信息", "不要只看商品名。这里需要同时核对价格、评分、评论量、好评率、配送速度和风险，再决定是否加入购物车。", "继续到加入购物车", function () {
                logEvent("spatial_step_metrics_review", { productId: currentId, matchedCandidateRank: matchedCandidate.rank });
                window.setTimeout(function () { guideDetailPage(getSession() || session); }, 300);
            });
            return;
        }
        var addButton = document.querySelector(".order input.car:last-child") || document.querySelector(".order input.car");
        if (!addButton) return;
        showSpotlight(addButton, "第 5 步：加入购物车完成", "如果你认可这个候选，点击“加入购物车”。系统会记录是否满足多维需求、完成时长和失败次数。", "我来点击", function () {
            logEvent("spatial_step_cart_click", { productId: currentId, matchedCandidateRank: matchedCandidate.rank });
            addButton.click();
        });
    }

    function navigateToSearch(need) {
        var params = "sgExp=1&keyword=" + encodeURIComponent(need.query);
        if (need.kind) params += "&sgKind=" + encodeURIComponent(need.kind);
        window.location.href = pageUrl("search?" + params);
    }

    function findProductNode(productId) {
        return document.querySelector("[data-sg-product-id='" + String(productId).replace(/'/g, "\\'") + "']");
    }

    function productDetailUrlFromNode(node) {
        if (!node) return "";
        var link = node.querySelector("a[href*='/goods/detail/']");
        if (link && link.getAttribute("href")) return link.getAttribute("href");
        var id = node.getAttribute("data-sg-product-id");
        return id ? pageUrl("goods/detail/" + id) : "";
    }

    function openProductDetailFromNode(node) {
        var href = productDetailUrlFromNode(node);
        if (href) window.location.href = href;
    }

    function candidateNodesInDom(session) {
        return rankedCandidateNodesInDom(session).map(function (item) {
            return item.node;
        });
    }

    function rankedCandidateNodesInDom(session) {
        if (!session) return [];
        var exactIds = {};
        candidateIds(session).forEach(function (id) {
            exactIds[String(id)] = true;
        });
        var seen = {};
        return Array.prototype.slice.call(document.querySelectorAll("[data-sg-product='true']")).map(function (node, index) {
            var productId = node.getAttribute("data-sg-product-id");
            var matched = candidateById(session, productId);
            if (!matched) return null;
            var key = String(productId);
            if (seen[key]) return null;
            seen[key] = true;
            return {
                node: node,
                candidate: matched,
                exact: !!exactIds[key],
                index: index
            };
        }).filter(Boolean).sort(function (a, b) {
            if (a.exact !== b.exact) return a.exact ? -1 : 1;
            if (Number(a.candidate.rank || 999) !== Number(b.candidate.rank || 999)) {
                return Number(a.candidate.rank || 999) - Number(b.candidate.rank || 999);
            }
            return a.index - b.index;
        }).slice(0, CANDIDATE_COUNT);
    }

    function markRecommendedCandidates(session) {
        Array.prototype.slice.call(document.querySelectorAll(".sg-recommended-candidate")).forEach(function (node) {
            node.classList.remove("sg-recommended-candidate");
            node.removeAttribute("tabindex");
            var ribbon = node.querySelector(".sg-candidate-ribbon");
            var reason = node.querySelector(".sg-candidate-reason");
            if (ribbon) ribbon.parentNode.removeChild(ribbon);
            if (reason) reason.parentNode.removeChild(reason);
        });
        if (!session || taskMeta(session.taskId).condition !== "spatial") return;
        rankedCandidateNodesInDom(session).forEach(function (entry, index) {
            var node = entry.node;
            var candidate = entry.candidate;
            node.classList.add("sg-recommended-candidate");
            node.setAttribute("tabindex", "0");
            node.insertAdjacentHTML("afterbegin", "<div class='sg-candidate-ribbon'>候选 " + (index + 1) + " · 分 " + candidate.score + "</div>");
            node.insertAdjacentHTML("beforeend", [
                "<div class='sg-candidate-reason' aria-label='推荐理由'>",
                candidateReasonHtml(candidate, index, session),
                "</div>"
            ].join(""));
        });
    }

    function appendCandidateRecommendation(session) {
        if (!session || taskMeta(session.taskId).condition !== "spatial") return;
        if (session.candidateReasonsSpoken) return;
        var candidates = (session.acceptedCandidates || []).slice(0, CANDIDATE_COUNT);
        if (!candidates.length) return;
        session.candidateReasonsSpoken = true;
        setSession(session);
        var thinkingNode = appendChat("正在整理候选组的推荐理由...", "ai", "avatar", { persist: false });
        requestRecommendationReason(session).then(function (result) {
            if (thinkingNode && thinkingNode.parentNode) thinkingNode.parentNode.removeChild(thinkingNode);
            var reason = result && result.reason;
            var provider = result && result.provider;
            var text = reason || localRecommendationReason(session);
            appendChat(text, "ai", "avatar");
            logEvent("spatial_candidate_reasons", {
                provider: provider || "local",
                hasMessage: !!reason,
                acceptedCandidates: candidates
            });
        });
    }

    function localRecommendationReason(session) {
        var candidates = (session.acceptedCandidates || []).slice(0, Math.min(3, CANDIDATE_COUNT));
        var preferenceText = preferenceSummary(session.preferenceWeights);
        var need = session.need || {};
        var criteriaText = (need.criteria || []).slice(0, 4).join("、");
        if (!candidates.length) {
            return "我会把本轮任务看作一个多目标选择问题：先满足品类、预算和核心用途，再比较评分、评论量、好评率、配送速度和售后风险。按" + preferenceText + "来看，候选需要同时接近功能语义和口碑指标，而不是只看价格或单一型号。";
        }
        var names = candidates.map(function (candidate, index) {
            return "候选" + (index + 1) + "「" + candidate.name + "」";
        }).join("、");
        var reasons = candidates.map(function (candidate) {
            return candidate.reason;
        }).join("；");
        return "我把本轮需求拆成品类约束、预算上限、功能语义和交易风险四类指标，先过滤掉明显跨品类或低匹配商品，再按「" + preferenceText + "」做多目标加权排序。"
            + (criteriaText ? "本轮重点约束包括：" + criteriaText + "。" : "")
            + "当前建议把注意力集中在 " + names + "，因为它们不是随机指定的单一答案，而是在同一搜索结果里同时满足价格、功能关键词、评分评论、好评率、配送和风险约束的高匹配候选组。"
            + "简要依据：" + reasons + "。如果同一型号出现多个卖方或 SKU，请优先比较被框出的候选组，鼠标移到候选卡片上可以查看每个商品的具体推荐理由。";
    }

    function productFromNode(node) {
        return normalizeProduct({
            goodsId: node.getAttribute("data-sg-product-id"),
            goodsName: node.getAttribute("data-sg-product-name") || sanitize(node.textContent).slice(0, 40),
            goodsIntro: node.getAttribute("data-sg-product-intro"),
            sellingPrice: node.getAttribute("data-sg-product-price"),
            goodsCategoryId: node.getAttribute("data-sg-category-id"),
            goodsCategoryName: node.getAttribute("data-sg-category-name"),
            goodsCoverImg: node.querySelector("img") ? node.querySelector("img").getAttribute("src") : ""
        });
    }

    function isNativeHomeProductCard(node) {
        return currentPage() === "index" && !!(node.closest("#sub_banner") || node.closest("#flash") || node.closest("#recommend"));
    }

    function enhanceProductCards() {
        Array.prototype.slice.call(document.querySelectorAll("[data-sg-product='true']")).forEach(function (node) {
            if (node.getAttribute("data-sg-detail") === "true") return;
            if (isNativeHomeProductCard(node)) {
                Array.prototype.slice.call(node.querySelectorAll("[data-sg-metrics='true']")).forEach(function (metric) {
                    if (metric.parentNode) metric.parentNode.removeChild(metric);
                });
                return;
            }
            if (node.querySelector("[data-sg-metrics='true']")) return;
            var product = productFromNode(node);
            node.insertAdjacentHTML("beforeend", metricsHtml(product));
        });
        var detail = document.querySelector("[data-sg-detail='true']");
        if (detail && !detail.querySelector("[data-sg-metrics='true']")) {
            var product = productFromNode(detail);
            var anchor = document.querySelector(".order") || detail;
            anchor.insertAdjacentHTML("beforebegin", "<div class='sg-detail-metrics'><strong class='sg-detail-metrics-title'>综合决策指标</strong>" + metricsHtml(product) + "</div>");
        }
        enhanceDetailContent();
    }

    function showSpotlight(element, title, text, primaryLabel, onPrimary) {
        removeSpotlight();
        if (!element) element = document.body;
        activeSpotlight = { element: element, onPrimary: onPrimary };
        element.classList.add("sg-spotlight-target");
        element.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
        moveAvatarWalker(element);
        var spot = document.querySelector("#shopguide-root .sg-spotlight");
        var box = spot.querySelector(".sg-spotlight-box");
        spot.classList.add("sg-spotlight-open");
        box.querySelector("strong").textContent = title;
        box.querySelector("p").textContent = text;
        box.querySelector("[data-sg-action='spotPrimary']").textContent = primaryLabel || "下一步";
        var nextButton = box.querySelector("[data-sg-action='spotNext']");
        if (nextButton) nextButton.hidden = true;
        window.setTimeout(positionSpotlightBox, 350);
    }

    function showClusterSpotlight(elements, title, text, primaryLabel, onPrimary, nextLabel, onNext) {
        removeSpotlight();
        elements = (elements || []).filter(Boolean);
        var primaryElement = elements[0] || document.body;
        activeSpotlight = { element: primaryElement, extraElements: elements, onPrimary: onPrimary, onNext: onNext };
        elements.forEach(function (element) {
            element.classList.add("sg-spotlight-target");
        });
        primaryElement.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
        moveAvatarWalker(primaryElement);
        var spot = document.querySelector("#shopguide-root .sg-spotlight");
        var box = spot.querySelector(".sg-spotlight-box");
        spot.classList.add("sg-spotlight-open");
        box.querySelector("strong").textContent = title;
        box.querySelector("p").textContent = text;
        box.querySelector("[data-sg-action='spotPrimary']").textContent = primaryLabel || "下一步";
        var nextButton = box.querySelector("[data-sg-action='spotNext']");
        if (nextButton) {
            nextButton.hidden = !onNext;
            nextButton.textContent = nextLabel || "下一个";
        }
        window.setTimeout(positionSpotlightBox, 350);
    }

    function positionSpotlightBox() {
        if (!activeSpotlight) return;
        var box = document.querySelector("#shopguide-root .sg-spotlight-box");
        var rect = activeSpotlight.element.getBoundingClientRect();
        var top = Math.min(window.innerHeight - box.offsetHeight - 18, Math.max(18, rect.bottom + 14));
        var left = Math.min(window.innerWidth - box.offsetWidth - 18, Math.max(18, rect.left));
        box.style.top = top + "px";
        box.style.left = left + "px";
    }

    function removeSpotlight() {
        if (activeSpotlight && activeSpotlight.extraElements) {
            activeSpotlight.extraElements.forEach(function (element) {
                element.classList.remove("sg-spotlight-target");
            });
        }
        if (activeSpotlight && activeSpotlight.element) {
            activeSpotlight.element.classList.remove("sg-spotlight-target");
        }
        activeSpotlight = null;
        var spot = document.querySelector("#shopguide-root .sg-spotlight");
        if (spot) spot.classList.remove("sg-spotlight-open");
        var root = document.getElementById("shopguide-root");
        if (root) root.classList.remove("sg-avatar-guiding");
        var walker = document.querySelector("#shopguide-root .sg-avatar-walker");
        if (walker) {
            walker.style.left = "";
            walker.style.top = "";
        }
    }

    function moveAvatarWalker(element) {
        var walker = document.querySelector("#shopguide-root .sg-avatar-walker");
        var root = document.getElementById("shopguide-root");
        if (!walker || !root || !element) return;
        root.classList.add("sg-avatar-guiding");
        window.setTimeout(function () {
            var rect = element.getBoundingClientRect();
            var x = Math.min(window.innerWidth - 92, Math.max(18, rect.left - 88));
            var y = Math.min(window.innerHeight - 100, Math.max(72, rect.top + Math.min(rect.height * 0.35, 120)));
            walker.style.left = x + "px";
            walker.style.top = y + "px";
        }, 120);
    }

    function showToast(text) {
        var toast = document.querySelector("#shopguide-root .sg-toast");
        toast.textContent = text;
        toast.hidden = false;
        window.clearTimeout(showToast.timer);
        showToast.timer = window.setTimeout(function () { toast.hidden = true; }, 3800);
    }

    function showPostTaskSurvey(session) {
        var root = document.getElementById("shopguide-root");
        if (!root || !session || session.surveySubmitted) return;
        Array.prototype.slice.call(root.querySelectorAll("[data-sg-survey]")).forEach(function (input) {
            input.value = "4";
            var value = root.querySelector("[data-sg-survey-value='" + input.getAttribute("data-sg-survey") + "']");
            if (value) value.textContent = "4";
        });
        root.classList.add("sg-survey-open");
        logEvent("survey_open", {
            selectedProductId: session.selectedProductId || "",
            selectedProductName: session.selectedProductName || ""
        });
    }

    function hidePostTaskSurvey() {
        var root = document.getElementById("shopguide-root");
        if (root) root.classList.remove("sg-survey-open");
        logEvent("survey_close");
    }

    function surveyValue(key) {
        var input = document.querySelector("#shopguide-root [data-sg-survey='" + key + "']");
        return input ? Number(input.value || 0) : 0;
    }

    function submitPostTaskSurvey() {
        var session = getSession();
        if (!session) return;
        var detail = {
            ease: surveyValue("ease"),
            confidence: surveyValue("confidence"),
            workload: surveyValue("workload"),
            usefulness: surveyValue("usefulness"),
            trust: surveyValue("trust"),
            selectedProductId: session.selectedProductId || "",
            selectedProductName: session.selectedProductName || "",
            recommendedOrderKey: session.recommendedOrderKey || "",
            recommendedOrder: session.recommendedOrder || [],
            durationMs: session.startedAtMs ? Date.now() - Number(session.startedAtMs) : "",
            failureCount: session.failureCount || 0,
            pageViews: countLoggedEvents("page_view"),
            productClicks: countLoggedEvents("product_click"),
            searchSubmits: countLoggedEvents("search_submit"),
            preferencePrompt: session.preferencePrompt || "",
            preferenceWeights: session.preferenceWeights || DEFAULT_WEIGHTS
        };
        session.surveySubmitted = true;
        setSession(session);
        logEvent("post_task_survey", detail);
        hidePostTaskSurvey();
        showToast("主观评价已记录。可以开始下一轮任务。");
    }

    function returnToSearchAfterFailure(session, productId) {
        if (!session || !session.need) return;
        session.detailGuideStage = "";
        session.searchGuideStage = "";
        setSession(session);
        setSettings({ panelOpen: true });
        logEvent("return_to_home_after_failure", {
            rejectedProductId: productId,
            failureCount: session.failureCount || 0
        });
        window.setTimeout(function () {
            window.location.href = pageUrl("index?sgTask=" + encodeURIComponent(session.taskId || "") + "&sgRound=" + encodeURIComponent(session.roundId || "") + "&retry=" + encodeURIComponent(session.failureCount || 0) + "&reload=" + Date.now());
        }, 1400);
    }

    function countLoggedEvents(namePrefix) {
        return getLogs().filter(function (row) {
            return row.event && row.event.indexOf(namePrefix) === 0;
        }).length;
    }

    function completeTaskFromCart(productId, eventName) {
        var session = getSession();
        if (!session || !session.need) return false;
        if (session.completed) {
            showToast(session.failed ? "本轮已因 3 次失败结束，请提交评价后开始下一轮。" : "本轮任务已完成，请提交评价后开始下一轮。");
            return true;
        }
        var product = findProductById(productId);
        var score = product ? scoreForNeed(product, session.need, session.preferenceWeights) : 0;
        var recommendationMatch = candidateById(session, productId);
        var evaluationMatch = product ? evaluationCandidateByProduct(session, product) : null;
        var primary = (session.evaluationCandidates && session.evaluationCandidates[0]) || primaryCandidate(session);
        var failures = product ? requirementFailures(product, session.need) : ["未能读取商品信息"];
        var isOptimal = !!(evaluationMatch && Number(evaluationMatch.rank || 0) === 1);
        var isAcceptable = !!evaluationMatch && failures.length === 0;
        var selectedQualityScore = isAcceptable ? Number(evaluationMatch.qualityScore || qualityForRank(evaluationMatch.rank)) : 0;
        if (!isAcceptable) {
            session.failureCount = (session.failureCount || 0) + 1;
            session.rejectedProductIds = (session.rejectedProductIds || []).concat([String(productId)]).slice(-12);
            setSession(session);
        }
        var durationMs = session.startedAtMs ? Date.now() - Number(session.startedAtMs) : "";
        logEvent(eventName || "add_to_cart", {
            productId: productId,
            productName: product ? product.name : "",
            success: isAcceptable,
            optimal: isOptimal,
            score: score,
            matchedCandidateRank: evaluationMatch ? evaluationMatch.rank : "",
            recommendedCandidateRank: recommendationMatch ? recommendationMatch.rank : "",
            selectedQualityScore: selectedQualityScore,
            requirementFailures: failures,
            acceptedCandidateIds: candidateIds(session),
            evaluationCandidateIds: evaluationCandidateIds(session),
            expectedProductId: primary ? primary.id : "",
            failureCount: session.failureCount || 0,
            attemptsRemaining: Math.max(0, MAX_ATTEMPTS - Number(session.failureCount || 0)),
            durationMs: durationMs
        });
        if (isAcceptable) {
            session.completed = true;
            session.completedAt = new Date().toISOString();
            session.selectedProductId = String(productId);
            session.selectedProductName = product ? product.name : "";
            session.selectedIsOptimal = isOptimal;
            session.selectedQualityScore = selectedQualityScore;
            session.selectedEvaluationRank = evaluationMatch ? evaluationMatch.rank : "";
            setSession(session);
            logEvent("task_complete", {
                selectedProductId: String(productId),
                selectedProductName: product ? product.name : "",
                recommendedOrderKey: session.recommendedOrderKey || "",
                recommendedOrder: session.recommendedOrder || [],
                success: true,
                optimal: isOptimal,
                score: score,
                matchedCandidateRank: evaluationMatch ? evaluationMatch.rank : "",
                recommendedCandidateRank: recommendationMatch ? recommendationMatch.rank : "",
                selectedQualityScore: selectedQualityScore,
                requirementFailures: failures,
                acceptedCandidateIds: candidateIds(session),
                acceptedCandidates: session.acceptedCandidates || [],
                evaluationCandidateIds: evaluationCandidateIds(session),
                evaluationCandidates: session.evaluationCandidates || [],
                terminalReason: "success",
                durationMs: durationMs,
                failureCount: session.failureCount || 0,
                pageViews: countLoggedEvents("page_view"),
                productClicks: countLoggedEvents("product_click"),
                searchSubmits: countLoggedEvents("search_submit"),
                spatialSteps: countLoggedEvents("spatial_step"),
                totalPageDwellMs: getLogs().reduce(function (sum, row) {
                    return sum + (row.event === "page_dwell" ? Number(row.detail.durationDeltaMs || 0) : 0);
                }, 0),
                currentPageDwellMs: Date.now() - pageLoadedAt
            });
            renderFromSession();
            removeSpotlight();
            showToast(isOptimal ? "任务成功：你选择了最高质量候选，完成质量分 1.00。" : "任务完成：该商品命中合格候选池，完成质量分 " + selectedQualityScore.toFixed(2) + "。");
            if (window.swal) {
                window.swal("任务完成", isOptimal ? "你选择了候选池中综合排序最高的商品，日志已记录。" : "该商品满足本轮硬性指标并命中候选池，完成质量分 " + selectedQualityScore.toFixed(2) + "。", "success");
            }
            showPostTaskSurvey(session);
        } else {
            logEvent("selection_rejected", {
                productId: productId,
                productName: product ? product.name : "",
                score: score,
                requirementFailures: failures,
                evaluationCandidateIds: evaluationCandidateIds(session),
                acceptedCandidateIds: candidateIds(session),
                failureCount: session.failureCount || 0,
                attemptsRemaining: Math.max(0, MAX_ATTEMPTS - Number(session.failureCount || 0))
            });
            if (Number(session.failureCount || 0) >= MAX_ATTEMPTS) {
                session.completed = true;
                session.failed = true;
                session.completedAt = new Date().toISOString();
                session.selectedProductId = String(productId);
                session.selectedProductName = product ? product.name : "";
                session.selectedIsOptimal = false;
                setSession(session);
                logEvent("task_complete", {
                    selectedProductId: String(productId),
                    selectedProductName: product ? product.name : "",
                    recommendedOrderKey: session.recommendedOrderKey || "",
                    recommendedOrder: session.recommendedOrder || [],
                    success: false,
                    optimal: false,
                    score: score,
                    matchedCandidateRank: "",
                    recommendedCandidateRank: recommendationMatch ? recommendationMatch.rank : "",
                    selectedQualityScore: 0,
                    requirementFailures: failures,
                    acceptedCandidateIds: candidateIds(session),
                    acceptedCandidates: session.acceptedCandidates || [],
                    evaluationCandidateIds: evaluationCandidateIds(session),
                    evaluationCandidates: session.evaluationCandidates || [],
                    terminalReason: "max_attempts",
                    durationMs: durationMs,
                    failureCount: session.failureCount || 0,
                    pageViews: countLoggedEvents("page_view"),
                    productClicks: countLoggedEvents("product_click"),
                    searchSubmits: countLoggedEvents("search_submit"),
                    spatialSteps: countLoggedEvents("spatial_step"),
                    totalPageDwellMs: getLogs().reduce(function (sum, row) {
                        return sum + (row.event === "page_dwell" ? Number(row.detail.durationDeltaMs || 0) : 0);
                    }, 0),
                    currentPageDwellMs: Date.now() - pageLoadedAt
                });
                renderFromSession();
                removeSpotlight();
                showToast("本轮已达到 3 次失败上限，测试结束，失败数据已记录。");
                if (window.swal) {
                    window.swal("本轮失败", "你已经用完 3 次尝试机会。本轮会以失败记录，请提交主观评价后开始下一轮。", "error");
                }
                showPostTaskSurvey(session);
                return true;
            }
            showToast("已记录一次失败：" + (failures[0] || "未命中合格候选池") + "，即将返回首页重新检索。");
            if (window.swal) {
                window.swal("还未完成", "这次加入购物车未满足本轮严格指标或未命中合格候选池，已记录为一次失败。你还剩 " + Math.max(0, MAX_ATTEMPTS - Number(session.failureCount || 0)) + " 次尝试机会，系统会返回首页重新检索。", "warning");
            }
            returnToSearchAfterFailure(session, productId);
        }
        return true;
    }

    function findProductById(productId) {
        var products = productsCache || [];
        for (var i = 0; i < products.length; i += 1) {
            if (String(products[i].id) === String(productId)) return products[i];
        }
        var detail = document.querySelector("[data-sg-detail='true']");
        if (detail && String(detail.getAttribute("data-sg-product-id")) === String(productId)) {
            return normalizeProduct({
                goodsId: detail.getAttribute("data-sg-product-id"),
                goodsName: detail.getAttribute("data-sg-product-name"),
                goodsIntro: detail.getAttribute("data-sg-product-intro"),
                sellingPrice: detail.getAttribute("data-sg-product-price"),
                goodsCoverImg: detail.querySelector("img") ? detail.querySelector("img").getAttribute("src") : ""
            });
        }
        return null;
    }

    function logPageDwell(reason, options) {
        var durationMs = Date.now() - pageLoadedAt;
        var deltaMs = durationMs - lastDwellSentMs;
        if (deltaMs < 1200 && reason !== "unload") return;
        lastDwellSentMs = durationMs;
        logEvent("page_dwell", {
            reason: reason,
            durationMs: durationMs,
            durationDeltaMs: deltaMs,
            hesitation: durationMs >= 20000,
            hesitationLevel: durationMs >= 60000 ? "long" : (durationMs >= 20000 ? "medium" : "low")
        }, options || {});
    }

    function bindBehaviorLogging() {
        enhanceProductCards();
        logEvent("page_view", {
            url: window.location.href,
            title: document.title,
            referrer: document.referrer,
            viewport: { width: window.innerWidth, height: window.innerHeight }
        });
        document.addEventListener("click", function (event) {
            var reasonOverlay = event.target.closest && event.target.closest(".sg-candidate-reason");
            if (reasonOverlay) {
                var recommendedProduct = reasonOverlay.closest("[data-sg-product='true']");
                if (recommendedProduct) {
                    event.preventDefault();
                    event.stopPropagation();
                    logEvent("candidate_reason_click", {
                        productId: recommendedProduct.getAttribute("data-sg-product-id"),
                        productName: recommendedProduct.getAttribute("data-sg-product-name")
                    });
                    openProductDetailFromNode(recommendedProduct);
                    return;
                }
            }
            var product = event.target.closest && event.target.closest("[data-sg-product='true']");
            if (product) {
                logEvent("product_click", {
                    productId: product.getAttribute("data-sg-product-id"),
                    productName: product.getAttribute("data-sg-product-name")
                });
            }
            var category = event.target.closest && event.target.closest("[data-sg-category='true']");
            if (category) {
                logEvent("category_click", {
                    categoryId: category.getAttribute("data-sg-category-id"),
                    categoryName: category.getAttribute("data-sg-category-name")
                });
            }
        }, true);
        var keyword = document.querySelector("#keyword");
        if (keyword) {
            keyword.addEventListener("keydown", function (event) {
                if (event.key === "Enter") logEvent("search_submit", { query: keyword.value });
            });
            keyword.addEventListener("input", function () {
                window.clearTimeout(bindBehaviorLogging.searchTimer);
                bindBehaviorLogging.searchTimer = window.setTimeout(function () {
                    logEvent("search_typing_pause", {
                        query: keyword.value,
                        length: keyword.value.length
                    });
                }, 1200);
            });
        }
        var searchButton = document.querySelector(".button.icon-search");
        if (searchButton) {
            searchButton.addEventListener("click", function () {
                logEvent("search_submit", { query: keyword ? keyword.value : "" });
            }, true);
        }
        var detail = document.querySelector("[data-sg-detail='true']");
        if (detail) {
            logEvent("product_view", {
                productId: detail.getAttribute("data-sg-product-id"),
                productName: detail.getAttribute("data-sg-product-name")
            });
        }
        var session = getSession();
        if (session && taskMeta(session.taskId).condition === "spatial" && !session.completed) {
            if (currentPage() === "search") {
                window.setTimeout(function () { guideSearchPage(getSession() || session); }, 800);
            }
            if (currentPage() === "detail") {
                window.setTimeout(function () { guideDetailPage(getSession() || session); }, 800);
            }
        }
        window.setInterval(function () {
            if (document.visibilityState === "visible") {
                logPageDwell("heartbeat");
            }
        }, 15000);
        document.addEventListener("visibilitychange", function () {
            logEvent("visibility_change", { state: document.visibilityState });
            if (document.visibilityState === "hidden") {
                logPageDwell("hidden", { beacon: true, keepalive: true });
            } else {
                pageLoadedAt = Date.now();
                lastDwellSentMs = 0;
                logEvent("page_visible_again", { url: window.location.href });
            }
        });
        document.addEventListener("keydown", function (event) {
            if (event.key !== "Enter" && event.key !== " ") return;
            var recommendedProduct = event.target.closest && event.target.closest(".sg-recommended-candidate");
            if (!recommendedProduct) return;
            event.preventDefault();
            logEvent("candidate_keyboard_open", {
                productId: recommendedProduct.getAttribute("data-sg-product-id"),
                productName: recommendedProduct.getAttribute("data-sg-product-name")
            });
            openProductDetailFromNode(recommendedProduct);
        });
        window.addEventListener("beforeunload", function () {
            logPageDwell("unload", { beacon: true, keepalive: true });
        });
    }

    function updateLogCount() {
        var summary = document.querySelector("#shopguide-root .sg-task-summary");
        if (!summary) return;
        var existing = summary.querySelector(".sg-log-count");
        if (!existing) {
            existing = document.createElement("p");
            existing.className = "sg-log-count";
            summary.appendChild(existing);
        }
        existing.textContent = "日志 " + getLogs().length + " 条";
    }

    function exportLogs(format) {
        var logs = getLogs();
        logEvent("export_" + format, { rows: logs.length });
        logs = getLogs();
        if (format === "json") {
            download("shopguide-logs-" + Date.now() + ".json", "application/json", JSON.stringify(logs, null, 2));
            return;
        }
        var headers = ["timestamp", "participantId", "taskId", "condition", "needId", "targetId", "targetName", "page", "event", "detail"];
        var rows = [headers.join(",")].concat(logs.map(function (row) {
            return headers.map(function (key) {
                var value = key === "detail" ? JSON.stringify(row.detail || {}) : row[key];
                return "\"" + String(value == null ? "" : value).replace(/"/g, "\"\"") + "\"";
            }).join(",");
        }));
        download("shopguide-logs-" + Date.now() + ".csv", "text/csv;charset=utf-8", rows.join("\n"));
    }

    function download(filename, type, content) {
        var blob = new Blob([content], { type: type });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.parentNode.removeChild(link);
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }

    window.ShopGuide = {
        completeTaskFromCart: completeTaskFromCart,
        startSpatialGuide: startSpatialGuide,
        showHelp: showHelp
    };

    ready(function () {
        buildRoot();
        bindBehaviorLogging();
        window.addEventListener("resize", positionSpotlightBox);
    });
})();

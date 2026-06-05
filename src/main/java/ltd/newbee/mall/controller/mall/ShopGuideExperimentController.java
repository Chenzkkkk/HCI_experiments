package ltd.newbee.mall.controller.mall;

import com.fasterxml.jackson.databind.ObjectMapper;
import ltd.newbee.mall.util.R;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

@RestController
public class ShopGuideExperimentController {

    private static final Object FILE_LOCK = new Object();
    private static final Path DATA_DIR = Paths.get(System.getProperty("user.dir"), "shopguide-data");
    private static final Path ENV_FILE = Paths.get(System.getProperty("user.dir"), ".env");
    private static final Path EVENT_FILE = DATA_DIR.resolve("events.ndjson");
    private static final Path SUMMARY_FILE = DATA_DIR.resolve("task-summary.csv");
    private static final Path SURVEY_FILE = DATA_DIR.resolve("survey-summary.csv");
    private static final String DEEPSEEK_API_KEY_NAME = "DEEPSEEK_API_KEY";
    private static final Pattern PARTICIPANT_PATTERN = Pattern.compile("^P(\\d+)$", Pattern.CASE_INSENSITIVE);
    private static final List<List<String>> LATIN_ORDERS = Arrays.asList(
            Arrays.asList("T1", "T2", "T3"),
            Arrays.asList("T1", "T3", "T2"),
            Arrays.asList("T2", "T1", "T3"),
            Arrays.asList("T2", "T3", "T1"),
            Arrays.asList("T3", "T1", "T2"),
            Arrays.asList("T3", "T2", "T1")
    );
    private static final List<String> SUMMARY_HEADERS = Arrays.asList(
            "serverReceivedAt", "timestamp", "participantId", "taskId", "condition",
            "recommendedOrderKey", "recommendedOrder", "sessionId", "roundId", "needId", "targetId", "selectedProductId",
            "selectedProductName", "success", "optimal", "score", "matchedCandidateRank",
            "acceptedCandidateIds", "terminalReason", "durationMs",
            "failureCount", "pageViews", "productClicks", "searchSubmits",
            "spatialSteps", "totalPageDwellMs", "currentPageDwellMs"
    );
    private static final List<String> SURVEY_HEADERS = Arrays.asList(
            "serverReceivedAt", "timestamp", "participantId", "taskId", "condition",
            "recommendedOrderKey", "recommendedOrder", "sessionId", "roundId", "needId", "selectedProductId", "selectedProductName",
            "ease", "confidence", "workload", "usefulness", "trust",
            "durationMs", "failureCount", "pageViews", "productClicks", "searchSubmits",
            "preferencePrompt", "preferenceWeights"
    );

    @Autowired
    private ObjectMapper objectMapper;

    @PostMapping("/shopguide/event")
    public R recordEvent(@RequestBody Map<String, Object> event, HttpServletRequest request) throws IOException {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("serverReceivedAt", Instant.now().toString());
        row.put("clientIp", request.getRemoteAddr());
        row.put("userAgent", request.getHeader("User-Agent"));
        row.putAll(event);

        synchronized (FILE_LOCK) {
            Path runDir = resolveRunDir(row);
            Path runEventFile = runDir.resolve("events.ndjson");
            Path runSummaryFile = runDir.resolve("task-summary.csv");
            Path runSurveyFile = runDir.resolve("survey-summary.csv");
            Path conditionDir = runDir.getParent();
            Path conditionEventFile = conditionDir.resolve("events.ndjson");
            Path conditionSummaryFile = conditionDir.resolve("task-summary.csv");
            Path conditionSurveyFile = conditionDir.resolve("survey-summary.csv");
            row.put("dataRunDir", runDir.toAbsolutePath().toString());
            String line = objectMapper.writeValueAsString(row) + System.lineSeparator();
            byte[] lineBytes = line.getBytes(StandardCharsets.UTF_8);

            Files.createDirectories(DATA_DIR);
            Files.createDirectories(conditionDir);
            Files.createDirectories(runDir);
            Files.write(EVENT_FILE, lineBytes, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
            Files.write(conditionEventFile, lineBytes, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
            Files.write(runEventFile, lineBytes, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
            if ("task_complete".equals(String.valueOf(event.get("event")))) {
                appendSummary(SUMMARY_FILE, row);
                appendSummary(conditionSummaryFile, row);
                appendSummary(runSummaryFile, row);
            }
            if ("post_task_survey".equals(String.valueOf(event.get("event")))) {
                appendSurvey(SURVEY_FILE, row);
                appendSurvey(conditionSurveyFile, row);
                appendSurvey(runSurveyFile, row);
            }
        }
        return R.success().add("eventFile", EVENT_FILE.toAbsolutePath().toString())
                .add("summaryFile", SUMMARY_FILE.toAbsolutePath().toString())
                .add("surveyFile", SURVEY_FILE.toAbsolutePath().toString())
                .add("runDir", String.valueOf(row.get("dataRunDir")));
    }

    @GetMapping("/shopguide/data-path")
    public R dataPath() {
        return R.success().add("eventFile", EVENT_FILE.toAbsolutePath().toString())
                .add("summaryFile", SUMMARY_FILE.toAbsolutePath().toString())
                .add("surveyFile", SURVEY_FILE.toAbsolutePath().toString())
                .add("dataDir", DATA_DIR.toAbsolutePath().toString());
    }

    @GetMapping("/shopguide/suggest-participant")
    public R suggestParticipant(@RequestParam(value = "participantId", required = false) String participantId) {
        String requestedParticipant = normalizeParticipantId(participantId);
        ExperimentOrderSuggestion suggestion = suggestExperimentOrder(requestedParticipant);
        String nextParticipantId = nextParticipantId();
        String effectiveParticipantId = requestedParticipant.length() > 0 ? requestedParticipant : nextParticipantId;
        return R.success().add("participantId", effectiveParticipantId)
                .add("suggestedNewParticipantId", nextParticipantId)
                .add("recommendedOrder", suggestion.recommendedOrder)
                .add("recommendedOrderKey", suggestion.recommendedOrderKey)
                .add("recommendedOrderLabel", String.join(" → ", suggestion.recommendedOrder))
                .add("nextTask", suggestion.nextTask)
                .add("completedTasks", suggestion.completedTasks)
                .add("completedParticipantCount", suggestion.completedParticipantCount)
                .add("participantComplete", suggestion.participantComplete)
                .add("orderStats", suggestion.orderStats)
                .add("dataDir", DATA_DIR.toAbsolutePath().toString());
    }

    @PostMapping("/shopguide/recommendation-reason")
    public R recommendationReason(@RequestBody Map<String, Object> payload) {
        String fallback = fallbackReason(payload);
        String key = deepSeekApiKey();
        if (key == null || key.trim().length() == 0) {
            return R.success().add("provider", "local").add("reason", fallback);
        }
        try {
            String reason = callDeepSeek(key.trim(),
                    "你是电商 HCI 实验中的空间型导购。请只基于 payload 中的真实商城候选、任务需求和偏好权重解释推荐，不得编造商品、型号、价格、评分或搜索词。输出中文 4-6 句，总长 220-320 字，不使用 Markdown。必须包含：先复述你理解的品类和预算/功能约束，再说明你如何权衡价格、评分、评论量、好评率、配送和售后风险，最后说明为什么这组被框出的候选值得继续比较。不要说标准答案、命中、正确答案或系统作弊，也不要替用户做最终决定。",
                    "任务、用户偏好和候选如下，请生成动态人偶旁边展示的空间导购推荐说明：" + objectMapper.writeValueAsString(payload),
                    460);
            if (reason != null && reason.trim().length() > 0) {
                return R.success().add("provider", "deepseek").add("reason", reason.trim());
            }
        } catch (IOException ignored) {
        }
        return R.success().add("provider", "local-fallback").add("reason", fallback);
    }

    @PostMapping("/shopguide/assistant-chat")
    public R assistantChat(@RequestBody Map<String, Object> payload) {
        String fallback = fallbackAssistantChat(payload);
        String key = deepSeekApiKey();
        if (key == null || key.trim().length() == 0) {
            return R.success().add("provider", "local").add("message", fallback);
        }
        try {
            String channel = String.valueOf(payload.get("channel"));
            boolean spatial = "spatial".equalsIgnoreCase(channel);
            String systemPrompt = spatial
                    ? "你是电商 HCI 实验中的空间型导购助手。你只能基于 payload.need、payload.candidates 和用户消息中真实存在的信息做判断，不能编造商品、型号、价格、评分或搜索词。输出中文 4-6 句，总长 220-300 字，不使用 Markdown。先说明你理解到的品类、预算、使用场景和用户偏好，再说明会按价格、功能匹配、评分、评论量、好评率、配送和售后风险做多维筛选；最后告诉用户你接下来会用页面聚光、候选框选和详情核对一步一步引导比较。不要说唯一标准答案、命中或正确答案，不要替用户做最终决定。"
                    : "你是电商 HCI 实验中的传统聊天式导购助手。你只能基于 payload.candidates 中真实存在的商城商品和指标做判断，不能编造型号、价格或搜索词，不能提到聚光灯、页面高亮、自动跳转或空间引导。前端会把最多 5 个候选商品渲染成卡片，所以你不要重复完整商品清单；请用中文纯文本输出 2-4 句，不要使用 Markdown、编号列表或粗体符号，说明综合排序依据、哪些指标最关键、用户应复制卡片中的稳定搜索词再比较哪些维度。";
            String userPrompt = "用户消息、实验任务、候选和偏好权重如下：" + objectMapper.writeValueAsString(payload);
            String message = callDeepSeek(key.trim(), systemPrompt, userPrompt, spatial ? 460 : 320);
            if (message != null && message.trim().length() > 0) {
                return R.success().add("provider", "deepseek").add("message", message.trim());
            }
        } catch (IOException ignored) {
        }
        return R.success().add("provider", "local-fallback").add("message", fallback);
    }

    private String deepSeekApiKey() {
        String key = trimToNull(System.getenv(DEEPSEEK_API_KEY_NAME));
        if (key != null) {
            return key;
        }
        key = trimToNull(System.getProperty(DEEPSEEK_API_KEY_NAME));
        if (key != null) {
            return key;
        }
        return readEnvValue(DEEPSEEK_API_KEY_NAME);
    }

    private String readEnvValue(String name) {
        if (!Files.exists(ENV_FILE)) {
            return "";
        }
        try (BufferedReader reader = Files.newBufferedReader(ENV_FILE, StandardCharsets.UTF_8)) {
            String line;
            while ((line = reader.readLine()) != null) {
                String trimmed = line.trim();
                if (trimmed.length() == 0 || trimmed.startsWith("#")) {
                    continue;
                }
                int equalsIndex = trimmed.indexOf('=');
                if (equalsIndex <= 0) {
                    continue;
                }
                String key = trimmed.substring(0, equalsIndex).trim();
                if (name.equals(key)) {
                    return stripEnvQuotes(trimmed.substring(equalsIndex + 1).trim());
                }
            }
        } catch (IOException ignored) {
            return "";
        }
        return "";
    }

    private String stripEnvQuotes(String value) {
        if (value.length() >= 2) {
            char first = value.charAt(0);
            char last = value.charAt(value.length() - 1);
            if ((first == '"' && last == '"') || (first == '\'' && last == '\'')) {
                return value.substring(1, value.length() - 1);
            }
        }
        return value;
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.length() == 0 ? null : trimmed;
    }

    @SuppressWarnings("unchecked")
    private String fallbackReason(Map<String, Object> payload) {
        Object needObj = payload.get("need");
        Map<String, Object> need = needObj instanceof Map ? (Map<String, Object>) needObj : new LinkedHashMap<>();
        Object candidatesObj = payload.get("candidates");
        List<Object> candidates = candidatesObj instanceof List ? (List<Object>) candidatesObj : new ArrayList<>();
        StringBuilder builder = new StringBuilder();
        builder.append("我建议优先比较这组候选，而不是只盯一个商品。");
        Object description = need.get("description");
        if (description != null && String.valueOf(description).trim().length() > 0) {
            builder.append("它们更贴近本轮需求：").append(shorten(String.valueOf(description), 70)).append("。");
        }
        Object preferencePrompt = payload.get("preferencePrompt");
        if (preferencePrompt != null && String.valueOf(preferencePrompt).trim().length() > 0) {
            builder.append("同时已参考用户偏好：").append(shorten(String.valueOf(preferencePrompt), 48)).append("。");
        }
        builder.append("综合看，候选组在预算、用途匹配、评分评论、好评率、配送和风险之间更均衡。");
        int shown = Math.min(3, candidates.size());
        if (shown > 0) {
            builder.append("其中");
            for (int i = 0; i < shown; i += 1) {
                Object itemObj = candidates.get(i);
                if (!(itemObj instanceof Map)) {
                    continue;
                }
                Map<String, Object> item = (Map<String, Object>) itemObj;
                if (i > 0) {
                    builder.append("；");
                }
                builder.append("候选").append(i + 1).append("「")
                        .append(shorten(String.valueOf(item.get("name")), 24)).append("」")
                        .append("的优势是").append(shorten(String.valueOf(item.get("reason")), 52));
            }
            builder.append("。");
        }
        builder.append("任选候选组中的商品加购都可以完成本轮。");
        return builder.toString();
    }

    @SuppressWarnings("unchecked")
    private String fallbackAssistantChat(Map<String, Object> payload) {
        Object needObj = payload.get("need");
        Map<String, Object> need = needObj instanceof Map ? (Map<String, Object>) needObj : new LinkedHashMap<>();
        String channel = String.valueOf(payload.get("channel"));
        String userText = shorten(String.valueOf(payload.get("userText")), 48);
        String query = shorten(String.valueOf(need.get("query")), 64);
        Object criteriaObj = need.get("criteria");
        Object candidatesObj = payload.get("candidates");
        List<Object> candidates = candidatesObj instanceof List ? (List<Object>) candidatesObj : new ArrayList<>();
        String criteria = criteriaObj instanceof List ? shorten(String.valueOf(criteriaObj), 90) : "";
        if ("spatial".equalsIgnoreCase(channel)) {
            return "我已理解你的偏好：" + userText + "。我会先按预算、功能、口碑、配送和风险重排候选，再用聚光灯从搜索入口、候选组到详情页连续引导你核对。";
        }
        StringBuilder builder = new StringBuilder();
        builder.append("我会按任务需求和你的输入综合比较这些真实候选。先搜索「").append(query)
                .append("」，再复制下方卡片中的具体搜索词定位商品；比较时重点看")
                .append(criteria).append("。");
        int shown = Math.min(4, candidates.size());
        if (shown > 0) {
            builder.append("本轮排序只从当前商城候选中产生，不使用临时编造的型号。");
        }
        for (int i = 0; i < shown; i += 1) {
            Object itemObj = candidates.get(i);
            if (!(itemObj instanceof Map)) {
                continue;
            }
            Map<String, Object> item = (Map<String, Object>) itemObj;
            if (i > 0) {
                builder.append("；");
            }
            builder.append("候选").append(i + 1).append("「")
                    .append(shorten(String.valueOf(item.get("name")), 24))
                    .append("」优势：").append(shorten(String.valueOf(item.get("reason")), 42));
        }
        builder.append("。最后在价格、评分、评论量、好评率、配送和售后风险之间做均衡选择。");
        return builder.toString();
    }

    private String callDeepSeek(String apiKey, String systemPrompt, String userPrompt, int maxTokens) throws IOException {
        URL url = new URL("https://api.deepseek.com/chat/completions");
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setRequestMethod("POST");
        connection.setConnectTimeout(5000);
        connection.setReadTimeout(12000);
        connection.setDoOutput(true);
        connection.setRequestProperty("Authorization", "Bearer " + apiKey);
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", "deepseek-chat");
        body.put("temperature", 0.2);
        body.put("max_tokens", maxTokens);
        List<Map<String, String>> messages = new ArrayList<>();
        Map<String, String> system = new LinkedHashMap<>();
        system.put("role", "system");
        system.put("content", systemPrompt);
        messages.add(system);
        Map<String, String> user = new LinkedHashMap<>();
        user.put("role", "user");
        user.put("content", userPrompt);
        messages.add(user);
        body.put("messages", messages);

        byte[] bodyBytes = objectMapper.writeValueAsString(body).getBytes(StandardCharsets.UTF_8);
        try (OutputStream output = connection.getOutputStream()) {
            output.write(bodyBytes);
        }
        InputStream input = connection.getResponseCode() >= 200 && connection.getResponseCode() < 300
                ? connection.getInputStream() : connection.getErrorStream();
        String response = readStream(input);
        if (connection.getResponseCode() < 200 || connection.getResponseCode() >= 300) {
            throw new IOException("DeepSeek response " + connection.getResponseCode());
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> responseMap = objectMapper.readValue(response, Map.class);
        Object choicesObj = responseMap.get("choices");
        if (!(choicesObj instanceof List) || ((List<?>) choicesObj).isEmpty()) {
            return "";
        }
        Object first = ((List<?>) choicesObj).get(0);
        if (!(first instanceof Map)) {
            return "";
        }
        Object messageObj = ((Map<?, ?>) first).get("message");
        if (!(messageObj instanceof Map)) {
            return "";
        }
        Object content = ((Map<?, ?>) messageObj).get("content");
        return content == null ? "" : String.valueOf(content);
    }

    private String readStream(InputStream input) throws IOException {
        if (input == null) {
            return "";
        }
        StringBuilder builder = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                builder.append(line);
            }
        }
        return builder.toString();
    }

    private String shorten(String text, int maxLength) {
        if (text == null || "null".equals(text)) {
            return "";
        }
        String compact = text.trim().replaceAll("\\s+", " ");
        return compact.length() <= maxLength ? compact : compact.substring(0, Math.max(0, maxLength - 1)) + "…";
    }

    private void appendSummary(Path summaryFile, Map<String, Object> row) throws IOException {
        summaryFile = prepareCsvFile(summaryFile, SUMMARY_HEADERS);
        boolean needsHeader = !Files.exists(summaryFile) || Files.size(summaryFile) == 0;
        StringBuilder builder = new StringBuilder();
        if (needsHeader) {
            builder.append(String.join(",", SUMMARY_HEADERS)).append(System.lineSeparator());
        }
        for (int i = 0; i < SUMMARY_HEADERS.size(); i += 1) {
            if (i > 0) {
                builder.append(",");
            }
            builder.append(csvValue(valueByPath(row, SUMMARY_HEADERS.get(i))));
        }
        builder.append(System.lineSeparator());
        Files.write(summaryFile, builder.toString().getBytes(StandardCharsets.UTF_8),
                StandardOpenOption.CREATE, StandardOpenOption.APPEND);
    }

    private void appendSurvey(Path surveyFile, Map<String, Object> row) throws IOException {
        appendCsv(surveyFile, row, SURVEY_HEADERS);
    }

    private void appendCsv(Path csvFile, Map<String, Object> row, List<String> headers) throws IOException {
        csvFile = prepareCsvFile(csvFile, headers);
        boolean needsHeader = !Files.exists(csvFile) || Files.size(csvFile) == 0;
        StringBuilder builder = new StringBuilder();
        if (needsHeader) {
            builder.append(String.join(",", headers)).append(System.lineSeparator());
        }
        for (int i = 0; i < headers.size(); i += 1) {
            if (i > 0) {
                builder.append(",");
            }
            builder.append(csvValue(valueByPath(row, headers.get(i))));
        }
        builder.append(System.lineSeparator());
        Files.write(csvFile, builder.toString().getBytes(StandardCharsets.UTF_8),
                StandardOpenOption.CREATE, StandardOpenOption.APPEND);
    }

    private Path prepareCsvFile(Path csvFile, List<String> headers) throws IOException {
        if (!Files.exists(csvFile) || Files.size(csvFile) == 0) {
            return csvFile;
        }
        String firstLine;
        try (BufferedReader reader = Files.newBufferedReader(csvFile, StandardCharsets.UTF_8)) {
            firstLine = reader.readLine();
        }
        String expected = String.join(",", headers);
        if (expected.equals(firstLine)) {
            return csvFile;
        }
        Files.move(csvFile, legacyCsvPath(csvFile), StandardCopyOption.REPLACE_EXISTING);
        return csvFile;
    }

    private Path legacyCsvPath(Path csvFile) {
        String name = csvFile.getFileName().toString();
        int dotIndex = name.lastIndexOf('.');
        String stamp = String.valueOf(System.currentTimeMillis());
        String legacyName = dotIndex > 0
                ? name.substring(0, dotIndex) + "-legacy-" + stamp + name.substring(dotIndex)
                : name + "-legacy-" + stamp;
        return csvFile.resolveSibling(legacyName);
    }

    private Path resolveRunDir(Map<String, Object> row) {
        String taskId = cleanSegment(String.valueOf(valueByPath(row, "taskId")), "unassigned").toUpperCase();
        if (!("T1".equals(taskId) || "T2".equals(taskId) || "T3".equals(taskId))) {
            taskId = "unassigned";
        }
        String participantId = cleanSegment(String.valueOf(valueByPath(row, "participantId")), "anonymous");
        String roundId = cleanSegment(String.valueOf(valueByPath(row, "roundId")), "");
        String timestamp = cleanSegment(String.valueOf(valueByPath(row, "timestamp")), "");
        String runName = roundId.length() > 0 ? roundId : participantId + "-" + timestamp;
        return DATA_DIR.resolve(taskId).resolve(cleanSegment(runName, "run"));
    }

    private String cleanSegment(String value, String fallback) {
        String text = value == null || "null".equals(value) ? "" : value.trim();
        if (text.length() == 0) {
            text = fallback;
        }
        text = text.replaceAll("[\\\\/:*?\"<>|\\s]+", "_");
        text = text.replaceAll("[^A-Za-z0-9._-]", "_");
        if (text.length() == 0) {
            text = fallback;
        }
        return text.length() > 120 ? text.substring(0, 120) : text;
    }

    private ExperimentOrderSuggestion suggestExperimentOrder(String participantId) {
        Map<String, List<TaskCompletion>> completionsByParticipant = taskCompletionsByParticipant();
        Map<String, Integer> orderCounts = emptyOrderCounts();
        for (Map.Entry<String, List<TaskCompletion>> entry : completionsByParticipant.entrySet()) {
            List<String> sequence = completedSequence(entry.getValue());
            if (sequence.size() >= 3) {
                String key = orderKey(sequence.subList(0, 3));
                if (orderCounts.containsKey(key)) {
                    orderCounts.put(key, orderCounts.get(key) + 1);
                }
            }
        }

        List<String> completedTasks = new ArrayList<>();
        if (participantId != null && participantId.trim().length() > 0) {
            List<TaskCompletion> participantCompletions = completionsByParticipant.get(participantId.trim());
            if (participantCompletions != null) {
                completedTasks = completedSequence(participantCompletions);
            }
        }

        boolean participantComplete = completedTasks.size() >= 3;
        List<String> recommendedOrder;
        if (participantComplete) {
            recommendedOrder = new ArrayList<>(completedTasks.subList(0, 3));
        } else {
            recommendedOrder = chooseBalancedOrder(orderCounts, completedTasks);
        }
        String nextTask = participantComplete ? "" : nextTaskInOrder(recommendedOrder, completedTasks);

        ExperimentOrderSuggestion suggestion = new ExperimentOrderSuggestion();
        suggestion.recommendedOrder = recommendedOrder;
        suggestion.recommendedOrderKey = orderKey(recommendedOrder);
        suggestion.nextTask = nextTask;
        suggestion.completedTasks = completedTasks;
        suggestion.participantComplete = participantComplete;
        suggestion.completedParticipantCount = completedParticipantCount(orderCounts);
        suggestion.orderStats = orderStats(orderCounts, recommendedOrder);
        return suggestion;
    }

    private Map<String, List<TaskCompletion>> taskCompletionsByParticipant() {
        Map<String, List<TaskCompletion>> result = new HashMap<>();
        synchronized (FILE_LOCK) {
            if (!Files.exists(DATA_DIR)) {
                return result;
            }
            try (Stream<Path> paths = Files.walk(DATA_DIR)) {
                paths.filter(path -> path.getFileName() != null && "task-summary.csv".equals(path.getFileName().toString()))
                        .filter(this::isRunSummaryFile)
                        .forEach(path -> scanTaskSummaryForCompletions(path, result));
            } catch (IOException ignored) {
            }
        }
        for (List<TaskCompletion> completions : result.values()) {
            Collections.sort(completions, Comparator.comparing(completion -> completion.completedAt));
        }
        return result;
    }

    private boolean isRunSummaryFile(Path path) {
        Path absolute = path.toAbsolutePath().normalize();
        Path runDir = absolute.getParent();
        Path conditionDir = runDir == null ? null : runDir.getParent();
        Path parentOfCondition = conditionDir == null ? null : conditionDir.getParent();
        if (conditionDir == null || parentOfCondition == null) {
            return false;
        }
        if (!DATA_DIR.toAbsolutePath().normalize().equals(parentOfCondition)) {
            return false;
        }
        String condition = conditionDir.getFileName().toString().toUpperCase();
        return "T1".equals(condition) || "T2".equals(condition) || "T3".equals(condition);
    }

    private void scanTaskSummaryForCompletions(Path path, Map<String, List<TaskCompletion>> result) {
        try (Stream<String> lines = Files.lines(path, StandardCharsets.UTF_8)) {
            final List<String>[] headers = new List[] {null};
            lines.forEach(line -> {
                List<String> values = parseCsvLine(line);
                if (headers[0] == null) {
                    headers[0] = values;
                    return;
                }
                String participantId = normalizeParticipantId(csvField(headers[0], values, "participantId"));
                String taskId = csvField(headers[0], values, "taskId").trim().toUpperCase();
                if (participantId.length() == 0 || !("T1".equals(taskId) || "T2".equals(taskId) || "T3".equals(taskId))) {
                    return;
                }
                String completedAt = csvField(headers[0], values, "serverReceivedAt");
                if (completedAt.length() == 0) {
                    completedAt = csvField(headers[0], values, "timestamp");
                }
                if (completedAt.length() == 0) {
                    completedAt = path.toString();
                }
                result.computeIfAbsent(participantId, key -> new ArrayList<>())
                        .add(new TaskCompletion(participantId, taskId, completedAt));
            });
        } catch (IOException ignored) {
        }
    }

    private String csvField(List<String> headers, List<String> values, String key) {
        int index = headers.indexOf(key);
        if (index < 0 || index >= values.size()) {
            return "";
        }
        return values.get(index);
    }

    private List<String> completedSequence(List<TaskCompletion> completions) {
        List<String> sequence = new ArrayList<>();
        if (completions == null) {
            return sequence;
        }
        for (TaskCompletion completion : completions) {
            if (!sequence.contains(completion.taskId)) {
                sequence.add(completion.taskId);
            }
            if (sequence.size() >= 3) {
                break;
            }
        }
        return sequence;
    }

    private Map<String, Integer> emptyOrderCounts() {
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (List<String> order : LATIN_ORDERS) {
            counts.put(orderKey(order), 0);
        }
        return counts;
    }

    private List<String> chooseBalancedOrder(Map<String, Integer> orderCounts, List<String> completedPrefix) {
        List<String> best = null;
        int bestCount = Integer.MAX_VALUE;
        for (List<String> order : LATIN_ORDERS) {
            if (!startsWith(order, completedPrefix)) {
                continue;
            }
            int count = orderCounts.getOrDefault(orderKey(order), 0);
            if (best == null || count < bestCount) {
                best = order;
                bestCount = count;
            }
        }
        if (best == null) {
            for (List<String> order : LATIN_ORDERS) {
                int count = orderCounts.getOrDefault(orderKey(order), 0);
                if (best == null || count < bestCount) {
                    best = order;
                    bestCount = count;
                }
            }
        }
        return new ArrayList<>(best == null ? LATIN_ORDERS.get(0) : best);
    }

    private boolean startsWith(List<String> order, List<String> prefix) {
        if (prefix == null || prefix.isEmpty()) {
            return true;
        }
        if (prefix.size() > order.size()) {
            return false;
        }
        for (int i = 0; i < prefix.size(); i += 1) {
            if (!order.get(i).equals(prefix.get(i))) {
                return false;
            }
        }
        return true;
    }

    private String nextTaskInOrder(List<String> order, List<String> completedTasks) {
        for (String task : order) {
            if (completedTasks == null || !completedTasks.contains(task)) {
                return task;
            }
        }
        return "";
    }

    private int completedParticipantCount(Map<String, Integer> orderCounts) {
        int count = 0;
        for (Integer value : orderCounts.values()) {
            count += value == null ? 0 : value;
        }
        return count;
    }

    private List<Map<String, Object>> orderStats(Map<String, Integer> orderCounts, List<String> recommendedOrder) {
        List<Map<String, Object>> stats = new ArrayList<>();
        String recommendedKey = orderKey(recommendedOrder);
        for (List<String> order : LATIN_ORDERS) {
            String key = orderKey(order);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("order", order);
            row.put("key", key);
            row.put("label", String.join(" → ", order));
            row.put("count", orderCounts.getOrDefault(key, 0));
            row.put("recommended", key.equals(recommendedKey));
            stats.add(row);
        }
        return stats;
    }

    private String orderKey(List<String> order) {
        return String.join("-", order == null ? new ArrayList<>() : order);
    }

    private String normalizeParticipantId(String participantId) {
        if (participantId == null || "null".equals(participantId)) {
            return "";
        }
        String text = participantId.trim().replaceAll("\\s+", "");
        return text.length() > 40 ? text.substring(0, 40) : text;
    }

    private String nextParticipantId() {
        final int[] max = new int[] {0};
        synchronized (FILE_LOCK) {
            if (Files.exists(DATA_DIR)) {
                try (Stream<Path> paths = Files.walk(DATA_DIR)) {
                    paths.filter(path -> path.getFileName() != null)
                            .forEach(path -> {
                                String fileName = path.getFileName().toString();
                                if ("events.ndjson".equals(fileName)) {
                                    scanParticipantFile(path, max);
                                }
                                if ("task-summary.csv".equals(fileName)) {
                                    scanSummaryFile(path, max);
                                }
                            });
                } catch (IOException ignored) {
                }
            }
        }
        int next = Math.max(1, max[0] + 1);
        return String.format("P%02d", next);
    }

    @SuppressWarnings("unchecked")
    private void scanParticipantFile(Path path, int[] max) {
        try (Stream<String> lines = Files.lines(path, StandardCharsets.UTF_8)) {
            lines.forEach(line -> {
                try {
                    Map<String, Object> row = objectMapper.readValue(line, Map.class);
                    int number = participantNumber(String.valueOf(row.get("participantId")));
                    if (number > max[0]) {
                        max[0] = number;
                    }
                } catch (IOException ignored) {
                }
            });
        } catch (IOException ignored) {
        }
    }

    private void scanSummaryFile(Path path, int[] max) {
        try (Stream<String> lines = Files.lines(path, StandardCharsets.UTF_8)) {
            final int[] participantIndex = new int[] {-1};
            lines.forEach(line -> {
                List<String> values = parseCsvLine(line);
                if (participantIndex[0] < 0) {
                    participantIndex[0] = values.indexOf("participantId");
                    return;
                }
                if (participantIndex[0] >= 0 && participantIndex[0] < values.size()) {
                    int number = participantNumber(values.get(participantIndex[0]));
                    if (number > max[0]) {
                        max[0] = number;
                    }
                }
            });
        } catch (IOException ignored) {
        }
    }

    private List<String> parseCsvLine(String line) {
        java.util.ArrayList<String> values = new java.util.ArrayList<>();
        StringBuilder current = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i += 1) {
            char ch = line.charAt(i);
            if (quoted && ch == '"' && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                current.append('"');
                i += 1;
            } else if (ch == '"') {
                quoted = !quoted;
            } else if (ch == ',' && !quoted) {
                values.add(current.toString());
                current.setLength(0);
            } else {
                current.append(ch);
            }
        }
        values.add(current.toString());
        return values;
    }

    private int participantNumber(String participantId) {
        if (participantId == null) {
            return 0;
        }
        Matcher matcher = PARTICIPANT_PATTERN.matcher(participantId.trim());
        if (!matcher.matches()) {
            return 0;
        }
        try {
            return Integer.parseInt(matcher.group(1));
        } catch (NumberFormatException ignored) {
            return 0;
        }
    }

    @SuppressWarnings("unchecked")
    private Object valueByPath(Map<String, Object> row, String key) {
        Object value = row.get(key);
        if (value != null) {
            return value;
        }
        Object detail = row.get("detail");
        if (detail instanceof Map) {
            return ((Map<String, Object>) detail).get(key);
        }
        return "";
    }

    private String csvValue(Object value) throws IOException {
        String text;
        if (value == null) {
            text = "";
        } else if (value instanceof Number || value instanceof Boolean) {
            text = String.valueOf(value);
        } else if (value instanceof Map || value instanceof List) {
            text = objectMapper.writeValueAsString(value);
        } else {
            text = String.valueOf(value);
        }
        return "\"" + text.replace("\"", "\"\"") + "\"";
    }

    private static class TaskCompletion {
        final String participantId;
        final String taskId;
        final String completedAt;

        TaskCompletion(String participantId, String taskId, String completedAt) {
            this.participantId = participantId;
            this.taskId = taskId;
            this.completedAt = completedAt;
        }
    }

    private static class ExperimentOrderSuggestion {
        List<String> recommendedOrder = new ArrayList<>();
        String recommendedOrderKey = "";
        String nextTask = "";
        List<String> completedTasks = new ArrayList<>();
        boolean participantComplete = false;
        int completedParticipantCount = 0;
        List<Map<String, Object>> orderStats = new ArrayList<>();
    }
}

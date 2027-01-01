/**
 * Pure isomorphic built-in Agent preset metadata shared by server & client.
 */
export const BUILTIN_PRESETS = Object.freeze({
  standard: Object.freeze({
    label: "标准模式",
    description:
      "处理代码、文件和资料，适合大多数任务。Agent 会按需使用检索、编辑和终端等工具。",
  }),
  ptc: Object.freeze({
    label: "PTC 模式",
    description:
      "包含标准模式的所有能力，更适合批量调用工具，并对结果进行筛选、整理、去重、统计或汇总的任务。",
  }),
  minimal: Object.freeze({
    label: "极简模式",
    description:
      "Agent 使用终端和图片读取工具，并支持上下文压缩，适合测试和对比其基础表现。",
  }),
  cordis: Object.freeze({
    label: "创造模式",
    description:
      "用对话定制 DSH：让 Agent 编写插件，添加新功能或界面；也能组合工具和提示词，创建自己的模式。",
  }),
});

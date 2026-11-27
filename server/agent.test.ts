import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createAgent } from "./agent.ts";
import { createJsonTaskStore } from "./task-store.ts";
import type { ChatMessage } from "../shared/chat.ts";

test("中文验收流程、重启持久化和模糊匹配", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "xiaoming-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, "tasks.json");
  const tasks = createJsonTaskStore(filename);
  let reply = createAgent(tasks);
  const say = (content: string) => reply([{ role: "user", content }]);

  assert.match(await say("查看待办"), /清单还是空的/);
  assert.match(await say("帮我记一下买牛奶"), /好的～已添加买牛奶任务。/);
  assert.match(await say("再记一条取快递"), /已添加取快递任务/);
  assert.match(await say("我有哪些任务？"), /待办 · 2 项/);
  assert.match(await say("牛奶买好了"), /任务完成啦/);
  assert.match(await say("牛奶买好了"), /之前就完成啦/);
  assert.equal(tasks.list()[1].done, false);
  assert.match(await say("取快递这条删掉吧"), /把「取快递」从清单里删掉啦/);
  reply = createAgent(createJsonTaskStore(filename));
  assert.match(await say("再给我看看清单"), /已完成 · 1 项\n✓ 买牛奶/);
  assert.match(await say("删除不存在的任务"), /找不到/);

  await say("添加订牛奶");
  assert.match(await say("删除牛奶"), /找到多条/);
  assert.equal(tasks.list().length, 2);
});

test("截止日期按北京时间计算，子任务和属性可独立管理", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "xiaoming-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, "tasks.json");
  const clock = () => new Date("2026-11-26T16:30:00Z");
  let reply = createAgent(createJsonTaskStore(filename), clock);
  const say = (content: string) => reply([{ role: "user", content }]);
  assert.match(await say("今天有哪些任务到期？"), /没有/);
  assert.match(
    await say("今天下班前交材料，优先级高，工作量大"),
    /2026-11-27.*优先级 高.*工作量 大/,
  );
  assert.match(await say("给交材料添加子任务：明天核对附件"), /交材料 \/ 核对附件.*2026-11-28/);
  assert.match(await say("今天有哪些任务到期？"), /今天到期 · 1 项/);
  assert.match(
    await say("修改交材料 / 核对附件：截止今天，优先级低，工作量小"),
    /2026-11-27.*优先级 低.*工作量 小/,
  );
  reply = createAgent(createJsonTaskStore(filename), clock);
  assert.match(await say("今天有哪些任务到期？"), /今天到期 · 2 项/);
  assert.match(await say("完成交材料 / 核对附件"), /任务完成啦/);
  assert.match(await say("查看重点待办"), /重点待办 · 1 项/);
  assert.match(await say("重新打开核对附件"), /放回待办清单/);
  assert.match(await say("删除交材料"), /请先删除/);
  assert.match(await say("删除交材料 / 核对附件"), /删掉啦/);
  assert.match(await say("删除交材料"), /删掉啦/);
  assert.match(await say("添加2026-02-30交材料"), /请检查日期/);
});

test("上下文续问、按编号消歧和模型分支", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "xiaoming-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const tasks = createJsonTaskStore(join(directory, "tasks.json"));
  const clock = () => new Date("2026-11-27T10:00:00Z");
  const modelCalls: string[] = [];
  const reply = createAgent(tasks, clock, async (text) => {
    modelCalls.push(text);
    if (text === "模型超时") throw new Error("Timeout");
    if (text === "错误格式") return { action: "unknown" };
    if (text === "随便聊聊") return { action: "delete", target: "买牛奶" };
    return { action: "create", target: "交报告" };
  });
  const history: ChatMessage[] = [];
  async function say(content: string) {
    history.push({ role: "user", content });
    const answer = await reply(history);
    history.push({ role: "assistant", content: answer });
    return answer;
  }
  await say("记一下交材料");
  assert.match(await say("改成明天截止3"), /只记录日期/);
  assert.equal(tasks.list()[0].xiaoming?.dueDate, undefined);
  assert.match(await say("改成明天截至"), /2026-11-28/);
  assert.match(await say("好的，截止改到后天吧"), /2026-11-29/);
  assert.match(await say("改成明天截止"), /2026-11-28/);
  assert.match(await say("把这条调成优先级高吧"), /优先级 高/);
  await say("记一下买面包");
  assert.equal(await say("好的，面包买好了"), "收到！买面包任务完成啦。");
  assert.equal(tasks.list().find((task) => task.title === "买面包")?.done, true);
  await say("添加买牛奶");
  await say("添加订牛奶");
  assert.match(await say("完成牛奶"), /2\. 订牛奶/);
  assert.match(await say("第九条"), /有效编号/);
  assert.match(await say("第二条"), /订牛奶.*任务完成啦/);
  await say("牛奶还没买，先别勾掉");
  assert.deepEqual(modelCalls, []);
  assert.equal(tasks.list().find((task) => task.title === "买牛奶")?.done, false);
  const local = createAgent(tasks, clock, async () => ({ action: "help" }));
  const utterance = [{ role: "user", content: "交报告这事儿别让我忘了" }] satisfies ChatMessage[];
  assert.match(await local(utterance), /我可以帮你/);
  assert.match(await say(utterance[0].content), /已添加交报告任务/);
  assert.match(await say("模型超时"), /暂时无法理解/);
  assert.match(await say("错误格式"), /暂时无法理解/);
  assert.match(await say("随便聊聊"), /我可以帮你/);
  assert.equal(tasks.list().length, 5);
});

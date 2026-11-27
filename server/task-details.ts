import { z } from "zod";
import type { Task, TaskDetails } from "./task-store.ts";

const dateFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  dateStyle: "short",
});
export const datePattern =
  /^(今天|明天|后天|\d{4}-\d{2}-\d{2})(?:(?:下班|晚上|中午)前|前|到期)?\s*/u;

export function taskDate(value: string, now: Date) {
  const today = dateFormat.format(now);
  const offset = ["今天", "明天", "后天"].indexOf(value);
  if (offset < 0) return z.iso.date().safeParse(value).data;
  const date = new Date(today + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function parseTaskDetails(text: string, now: Date) {
  const details: TaskDetails = {};
  const parts = text.split(/[，,；;]/u);
  const firstField = parts.findIndex(
    (part, index) => index > 0 && /^(?:优先级|工作量|[高中低]优先级)/u.test(part.trim()),
  );
  const title = firstField < 0 ? text : parts.slice(0, firstField).join("，");
  const fields = firstField < 0 ? [] : parts.slice(firstField);
  const date = title.match(datePattern);
  if (date) {
    details.dueDate = taskDate(date[1], now);
    if (!details.dueDate) return undefined;
  }
  for (const field of fields) {
    const priority = field.trim().match(/^(?:优先级[：: ]*([高中低])|([高中低])优先级)$/u);
    const effort = field.trim().match(/^工作量[：: ]*([小中大])$/u);
    if (!priority && !effort) return undefined;
    if (priority) details.priority = (priority[1] ?? priority[2]) as TaskDetails["priority"];
    if (effort) details.effort = effort[1] as TaskDetails["effort"];
  }
  return { title: date ? title.slice(date[0].length).trim() : title.trim(), details };
}

export function describe(task: Task, tasks: Task[], today: string) {
  const parent = tasks.find((item) => item.id === task.xiaoming?.parentId);
  const details = [
    task.xiaoming?.dueDate &&
      (!task.done && task.xiaoming?.dueDate < today
        ? `已逾期 · ${task.xiaoming?.dueDate}`
        : `截止 ${task.xiaoming?.dueDate}`),
    task.xiaoming?.priority && `优先级 ${task.xiaoming?.priority}`,
    task.xiaoming?.effort && `工作量 ${task.xiaoming?.effort}`,
  ].filter(Boolean);
  return `${task.done ? "✓" : "○"} ${parent ? `${parent.title} / ` : ""}${task.title}${details.length ? `（${details.join(" · ")}）` : ""}`;
}

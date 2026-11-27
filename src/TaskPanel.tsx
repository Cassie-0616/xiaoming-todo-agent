import { useEffect, useState } from "react";
import { z } from "zod";

const taskList = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    done: z.boolean(),
    xiaoming: z
      .object({
        parentId: z.string().optional(),
        dueDate: z.string().optional(),
        priority: z.string().optional(),
        effort: z.string().optional(),
      })
      .optional(),
  }),
);
type Task = z.infer<typeof taskList>[number];

export function TaskPanel({ revision }: { revision: number }) {
  const [items, setItems] = useState<Task[]>();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    async function refresh() {
      try {
        const response = await fetch("/api/tasks", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const tasks = taskList.parse(await response.json());
        if (!controller.signal.aborted) setItems(tasks);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    return () => controller.abort();
  }, [revision, retry]);
  const tasks = items ?? [];
  const pending = tasks.filter((task) => !task.done).length;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    dateStyle: "short",
  }).format(new Date());

  function row(task: Task) {
    const details = task.xiaoming;
    const overdue = !task.done && details?.dueDate && details.dueDate < today;
    return (
      <div className={`task-row ${task.done ? "task-done" : ""}`}>
        <span className="task-check" aria-label={task.done ? "已完成" : "待办"}>
          {task.done ? "✓" : "○"}
        </span>
        <div>
          <div className="task-title">{task.title}</div>
          <div className="task-meta">
            {details?.dueDate && (
              <span className={overdue ? "overdue" : ""}>
                {overdue ? "逾期 " : ""}
                {details.dueDate}
              </span>
            )}
            {details?.priority && <span>{details.priority}优先级</span>}
            {details?.effort && <span>工作量{details.effort}</span>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <details className="task-panel" open>
      <summary>待办清单 {items && <span>{pending} 项待办</span>}</summary>
      <div className="task-panel-content" aria-busy={loading}>
        {loading && !items && <p role="status">正在加载清单…</p>}
        {failed && (
          <p role="alert">
            清单刷新失败。 <button onClick={() => setRetry(retry + 1)}>重试</button>
          </p>
        )}
        {!loading && !failed && !tasks.length && <p>清单还是空的。试着和小明说一件要做的事。</p>}
        <ul className="task-list">
          {tasks
            .filter((task) => !task.xiaoming?.parentId)
            .sort((a, b) => Number(a.done) - Number(b.done))
            .map((task) => {
              const children = tasks.filter((item) => item.xiaoming?.parentId === task.id);
              return (
                <li key={task.id}>
                  {row(task)}
                  {children.length > 0 && (
                    <ul>
                      {children.map((child) => (
                        <li key={child.id}>{row(child)}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
        </ul>
      </div>
    </details>
  );
}

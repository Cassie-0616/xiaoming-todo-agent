import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";

const taskDetails = z.object({
  dueDate: z.iso.date().optional(),
  parentId: z.string().optional(),
  priority: z.enum(["高", "中", "低"]).optional(),
  effort: z.enum(["小", "中", "大"]).optional(),
});
const storedTask = z.looseObject({
  id: z.string(),
  title: z.string(),
  done: z.boolean(),
  xiaoming: taskDetails.optional(),
});
const taskList = z.array(storedTask);
export type Task = z.infer<typeof storedTask>;
export type TaskDetails = z.infer<typeof taskDetails>;
type TaskChanges = Partial<Pick<Task, "title" | "done">>;

export interface TaskStore {
  list(): Task[];
  create(title: string, details?: TaskDetails): Task;
  update(id: string, changes: TaskChanges, details?: TaskDetails): Task | undefined;
  remove(id: string): boolean;
}

export function createJsonTaskStore(filename: string): TaskStore {
  function list(): Task[] {
    if (!existsSync(filename)) return [];
    return taskList.parse(JSON.parse(readFileSync(filename, "utf8")));
  }

  // 同一服务进程内同步完成读写；替换文件前，原清单始终完整可读。
  function save(tasks: Task[]) {
    mkdirSync(dirname(filename), { recursive: true });
    const temporary = filename + ".tmp";
    writeFileSync(temporary, JSON.stringify(tasks, null, 2) + "\n");
    renameSync(temporary, filename);
  }

  return {
    list,

    create(title, details) {
      const task = {
        id: randomUUID(),
        title,
        done: false,
        ...(details && Object.keys(details).length ? { xiaoming: details } : {}),
      };
      save([...list(), task]);
      return task;
    },

    update(id, changes, details) {
      const tasks = list();
      const task = tasks.find((item) => item.id === id);
      if (!task) return undefined;

      Object.assign(task, changes);
      if (details) task.xiaoming = { ...task.xiaoming, ...details };
      save(tasks);
      return task;
    },

    remove(id) {
      const tasks = list();
      const remaining = tasks.filter((task) => task.id !== id && task.xiaoming?.parentId !== id);
      if (remaining.length === tasks.length) return false;

      save(remaining);
      return true;
    },
  };
}

import { TaskPriority, TaskRecord, TaskStatus } from './tasks.dto';

export interface TaskSearchCriteria {
  projectId?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
}

export class TasksRepository {
  private readonly tasks = new Map<string, TaskRecord>();

  private clone(task: TaskRecord): TaskRecord {
    return { ...task };
  }

  public save(task: TaskRecord): TaskRecord {
    const copy = this.clone(task);
    this.tasks.set(copy.id, copy);
    return this.clone(copy);
  }

  public findById(id: string): TaskRecord | undefined {
    const found = this.tasks.get(id);
    return found ? this.clone(found) : undefined;
  }

  public findAllActive(criteria: TaskSearchCriteria = {}): TaskRecord[] {
    const result: TaskRecord[] = [];
    for (const task of this.tasks.values()) {
      if (!task.isActive) {
        continue;
      }
      if (criteria.projectId !== undefined && task.projectId !== criteria.projectId) {
        continue;
      }
      if (criteria.status !== undefined && task.status !== criteria.status) {
        continue;
      }
      if (criteria.priority !== undefined && task.priority !== criteria.priority) {
        continue;
      }
      result.push(this.clone(task));
    }
    return result;
  }

  public clear(): void {
    this.tasks.clear();
  }
}

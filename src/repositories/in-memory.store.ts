import { Project } from '../entities/project.entity';
import { Task, TaskStatus } from '../entities/task.entity';

export class InMemoryStore {
  private readonly projects = new Map<string, Project>();
  private readonly tasks = new Map<string, Task>();

  private cloneProject(project: Project): Project {
    return {
      ...project,
      userIds: [...project.userIds],
    };
  }

  private cloneTask(task: Task): Task {
    return { ...task };
  }

  public saveProject(project: Project): Project {
    const copy = this.cloneProject(project);
    this.projects.set(copy.id, copy);
    return this.cloneProject(copy);
  }

  public findProjectById(id: string): Project | undefined {
    const found = this.projects.get(id);
    return found ? this.cloneProject(found) : undefined;
  }

  public findAllActiveProjects(): Project[] {
    const result: Project[] = [];
    for (const project of this.projects.values()) {
      if (project.isActive) {
        result.push(this.cloneProject(project));
      }
    }
    return result;
  }

  public saveTask(task: Task): Task {
    const copy = this.cloneTask(task);
    this.tasks.set(copy.id, copy);
    return this.cloneTask(copy);
  }

  public findTaskById(id: string): Task | undefined {
    const found = this.tasks.get(id);
    return found ? this.cloneTask(found) : undefined;
  }

  public findTasksByProjectId(projectId: string, status?: TaskStatus): Task[] {
    const result: Task[] = [];
    for (const task of this.tasks.values()) {
      if (task.projectId !== projectId) {
        continue;
      }
      if (status !== undefined && task.status !== status) {
        continue;
      }
      result.push(this.cloneTask(task));
    }
    return result;
  }

  public clear(): void {
    this.projects.clear();
    this.tasks.clear();
  }
}

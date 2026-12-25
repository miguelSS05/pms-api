import { ProjectRecord } from './projects.dto';

export class ProjectsRepository {
  private readonly projects = new Map<string, ProjectRecord>();

  private clone(project: ProjectRecord): ProjectRecord {
    return {
      ...project,
      userIds: [...project.userIds],
    };
  }

  public save(project: ProjectRecord): ProjectRecord {
    const copy = this.clone(project);
    this.projects.set(copy.id, copy);
    return this.clone(copy);
  }

  public findById(id: string): ProjectRecord | undefined {
    const found = this.projects.get(id);
    return found ? this.clone(found) : undefined;
  }

  public findAllActive(): ProjectRecord[] {
    const result: ProjectRecord[] = [];
    for (const project of this.projects.values()) {
      if (project.isActive) {
        result.push(this.clone(project));
      }
    }
    return result;
  }

  public clear(): void {
    this.projects.clear();
  }
}

import { Project } from './projects.dto';

export class ProjectsRepository {
  private readonly projects = new Map<string, Project>();

  private clone(project: Project): Project {
    return {
      ...project,
      userIds: [...project.userIds],
    };
  }

  public save(project: Project): Project {
    const copy = this.clone(project);
    this.projects.set(copy.id, copy);
    return this.clone(copy);
  }

  public findById(id: string): Project | undefined {
    const found = this.projects.get(id);
    return found ? this.clone(found) : undefined;
  }

  public findAllActive(): Project[] {
    const result: Project[] = [];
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

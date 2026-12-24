import { Task } from './task.entity';

export interface Project {
  id: string;
  title: string;
  description: string | null;
  budget: number;
  startDate: string | null;
  dueDate: string;
  userIds: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectWithTasks extends Project {
  tasks: Task[];
}

export enum TaskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
}

export enum TaskStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  userId: string | null;
  estimatedStartTime: string | null;
  estimatedEndTime: string | null;
  actualStartTime: string | null;
  actualEndTime: string | null;
  supportedFiles: string | null;
  createdAt: string;
  updatedAt: string;
}

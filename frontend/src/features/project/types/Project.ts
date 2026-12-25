export interface Project {
  id: string;
  name: string;
  ownerId: string;
  myRole?: 'OWNER' | 'EDITOR' | 'VIEWER';
  diagramCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMember {
  id: string;
  projectId: string;
  userId?: string;
  email?: string;
  status?: 'ACTIVE' | 'PENDING';
  emailSent?: boolean;
  role: 'OWNER' | 'EDITOR' | 'VIEWER';
  user?: {
    id: string;
    name: string;
    email: string;
    pictureUrl: string | null;
  };
}

export interface ProjectInvite {
  id: string;
  projectId: string;
  email: string;
  role: 'EDITOR' | 'VIEWER';
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDomainAccess {
  id: string;
  projectId: string;
  domain: string;
  role: 'EDITOR' | 'VIEWER';
  createdAt: string;
  updatedAt: string;
}

export interface DiagramVersionDTO {
  id: string;
  diagramId?: string;
  versionNumber: number;
  status: string;
  basedOnVersionId?: string | null;
  createdBy?: string | null;
  publishedBy?: string | null;
  versionNote?: string | null;
  dslText?: string | null;
  revisionNumber?: number;
  createdAt?: string;
  publishedAt?: string | null;
  publishedByUser?: { name?: string | null; email?: string | null } | null;
}

export interface DiagramResponse {
  id: string;
  projectId: string;
  name: string;
  description?: string | null;
  latestPublishedVersionId: string | null;
  activeDraftVersionId: string | null;
  dslText: string | null;
  publishedDslText: string | null;
  versionTag: string;
  nodesData?: any;
  viewport: {
    x: number;
    y: number;
    zoom: number;
  };
  createdAt: string;
  updatedAt: string;
  updatedBy: string | null;
  updatedByName?: string;
  versions?: DiagramVersionDTO[];
}

export interface CreateDiagramRequest {
  name: string;
  projectId: string;
}

export interface UpdateDiagramRequest {
  name?: string | undefined;
  dslText?: string | undefined;
  nodesData?: Record<string, {x: number, y: number}> | undefined;
}

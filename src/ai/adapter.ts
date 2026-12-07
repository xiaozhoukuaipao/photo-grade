export interface AiStyle {
  id: string;
  name: string;
}

export const aiStyles: AiStyle[] = [
  { id: "ink", name: "水墨" },
  { id: "illustration", name: "插画" },
];

export class AiStyleUnavailableError extends Error {
  readonly styleId: string;

  constructor(styleId: string) {
    super("尚未配置 AI 模型");
    this.name = "AiStyleUnavailableError";
    this.styleId = styleId;
  }
}

export interface AiStyleRequest {
  image: HTMLImageElement;
  styleId: string;
}

export interface AiStyleAdapter {
  apply(request: AiStyleRequest): Promise<Blob>;
}

export class UnconfiguredAiAdapter implements AiStyleAdapter {
  apply(request: AiStyleRequest): Promise<Blob> {
    return Promise.reject(new AiStyleUnavailableError(request.styleId));
  }
}

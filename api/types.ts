export interface ApiRequest {
  method?: string;
  headers: Record<string, any>;
  body?: any;
  query?: Record<string, any>;
  url?: string;
}

export interface ApiResponse {
  setHeader(name: string, value: any): this;
  status(code: number): this;
  json(value: unknown): this;
  send(value?: any): this;
  end(value?: any): this;
}

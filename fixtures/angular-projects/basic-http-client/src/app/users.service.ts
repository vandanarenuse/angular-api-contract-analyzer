import { environment } from '../environments/environment';

// Minimal type stubs so the fixture parses cleanly without @angular/common/http installed
export interface HttpClient {
  get<T>(url: string, options?: unknown): T;
  post<T>(url: string, body: unknown, options?: unknown): T;
  put<T>(url: string, body: unknown, options?: unknown): T;
  patch<T>(url: string, body: unknown, options?: unknown): T;
  delete<T>(url: string, options?: unknown): T;
  request<T>(method: string, url: string, options?: unknown): T;
}

interface UrlFactory {
  createEndpoint(): string;
}

export class UsersService {
  constructor(
    private readonly http: HttpClient,
    private readonly urlFactory: UrlFactory
  ) {}

  getUsers() {
    return this.http.get('/api/users');
  }

  getUsersFromEnv() {
    return this.http.get(`${environment.apiUrl}/users`);
  }

  getUserById(id: string) {
    return this.http.get(`/api/users/${id}`);
  }

  createUser(payload: unknown) {
    return this.http.post('/api/users', payload);
  }

  replaceUser(id: string, payload: unknown) {
    return this.http.put(`/api/users/${id}`, payload);
  }

  updateUser(id: string, payload: unknown) {
    return this.http.patch(`/api/users/${id}`, payload);
  }

  deleteUser(id: string) {
    return this.http.delete(`/api/users/${id}`);
  }

  requestUsers() {
    return this.http.request('GET', '/api/users');
  }

  dynamicCall() {
    return this.http.get(this.urlFactory.createEndpoint());
  }
}

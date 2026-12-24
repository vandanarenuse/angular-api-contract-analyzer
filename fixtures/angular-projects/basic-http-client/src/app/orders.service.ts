import type { HttpClient } from './users.service';

declare function inject<T>(token: unknown): T;
declare const HttpClientToken: HttpClient;

export class OrdersService {
  private readonly http = inject<HttpClient>(HttpClientToken);

  getOrder(orderId: string) {
    return this.http.get(`/api/orders/${orderId}?include=items`);
  }

  undocumentedMetrics() {
    return this.http.get('/api/internal-metrics');
  }

  mismatchedHealthCheck() {
    return this.http.post('/api/health', {});
  }
}

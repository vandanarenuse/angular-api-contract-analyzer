import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class OrdersService {
  private readonly http = inject(HttpClient);

  getOrder(orderId: string): Observable<unknown> {
    return this.http.get(`/api/orders/${orderId}?include=items`);
  }

  getUndocumentedAuditEvents(): Observable<unknown> {
    return this.http.get('/api/internal/audit-events');
  }

  postHealthMismatch(): Observable<unknown> {
    return this.http.post('/api/health', {});
  }

  callDynamicEndpoint(): Observable<unknown> {
    return this.http.get(this.buildDynamicPath());
  }

  private buildDynamicPath(): string {
    return '/api/runtime-computed';
  }
}

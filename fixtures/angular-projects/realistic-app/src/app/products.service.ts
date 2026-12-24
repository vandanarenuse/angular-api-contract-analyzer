import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../environments/environment';

@Injectable({ providedIn: 'root' })
export class ProductsService {
  private readonly http = inject(HttpClient);

  listProducts() {
    return this.http.get('/api/products?page=1&limit=20');
  }

  getProduct(id: string) {
    return this.http.get(`/api/products/${id}`);
  }

  createProduct(body: unknown) {
    return this.http.post('/api/products', body);
  }

  deleteProduct(id: string) {
    return this.http.delete(`/api/products/${id}`);
  }

  listCategoriesFromEnv() {
    return this.http.get(`${environment.apiUrl}/categories`);
  }

  getAuditLogsUndocumented() {
    return this.http.get('/api/admin/audit-logs');
  }

  wrongHealthMethod() {
    return this.http.put('/api/health', {});
  }

  dynamicEndpoint() {
    return this.http.get(this.buildDynamicUrl());
  }

  private buildDynamicUrl(): string {
    return '/api/runtime';
  }
}

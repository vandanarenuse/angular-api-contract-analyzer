import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class UsersService {
  constructor(private readonly http: HttpClient) {}

  listUsers(): Observable<unknown> {
    return this.http.get('/api/users');
  }

  createUser(payload: unknown): Observable<unknown> {
    return this.http.post('/api/users', payload);
  }

  getUser(id: string): Observable<unknown> {
    return this.http.get(`/api/users/${id}`);
  }

  replaceUser(id: string, payload: unknown): Observable<unknown> {
    return this.http.put(`/api/users/${id}`, payload);
  }

  updateUser(id: string, payload: unknown): Observable<unknown> {
    return this.http.patch(`/api/users/${id}`, payload);
  }

  deleteUser(id: string): Observable<unknown> {
    return this.http.delete(`/api/users/${id}`);
  }

  getCurrentProfile(): Observable<unknown> {
    return this.http.get(`${environment.apiUrl}/profile`);
  }
}

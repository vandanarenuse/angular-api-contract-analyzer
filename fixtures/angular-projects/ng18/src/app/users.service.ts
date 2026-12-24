import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class UsersService {
  constructor(private readonly http: HttpClient) {}

  getUsers() {
    return this.http.get('/api/users');
  }

  getUser(id: string) {
    return this.http.get(`/api/users/${id}`);
  }
}

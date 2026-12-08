import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, timeout } from 'rxjs';

export interface ContactMessage {
  fullName: string;
  email: string;
  countryCode: string;
  phoneNo: string;
  subject: string;
  message: string;
  recaptchaToken: string;
}

export interface ContactMessageResponse {
  status: boolean;
  message: string;
}

@Injectable({ providedIn: 'root' })
export class SendmailService {
  constructor(private httpClient: HttpClient) {}

  sendMail(data: ContactMessage): Observable<ContactMessageResponse> {
    // Do not retry: a delayed response does not prove the email was not sent.
    return this.httpClient.post<ContactMessageResponse>(
      'https://api.upforex.com/api/v1/upforex/contact-us', data
    ).pipe(timeout(30000));
  }
}

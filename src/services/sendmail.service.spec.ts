import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { SendmailService } from './sendmail.service';

describe('Contact mail API contract', () => {
  let service: SendmailService;
  let http: HttpTestingController;
  const data = { fullName: 'Mr. Contact Visitor', email: 'visitor@example.test', countryCode: '+91', phoneNo: '9876543210', subject: 'Existing subject', message: 'Existing message', recaptchaToken: 'single-use-token' };
  const endpoint = 'https://api.upforex.com/api/v1/upforex/contact-us';
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(SendmailService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('posts the unchanged backend fields once and preserves its explicit response', () => {
    let result: any;
    service.sendMail(data).subscribe(response => result = response);
    const request = http.expectOne(endpoint);
    expect(request.request.method).toBe('POST'); expect(request.request.body).toEqual(data);
    request.flush({ status: true, message: 'Mail sent.' });
    expect(result).toEqual({ status: true, message: 'Mail sent.' });
  });

  it('preserves HTTP 500 status and response for the caller without automatic retries', () => {
    let failure: any;
    service.sendMail(data).subscribe({ error: error => failure = error });
    http.expectOne(endpoint).flush({ status: false, message: 'SMTP failure' }, { status: 500, statusText: 'OK' });
    expect(failure.status).toBe(500); expect(failure.error.message).toBe('SMTP failure');
    http.expectNone(endpoint);
  });

  it('bounds a stalled mail request without retrying a possibly delivered message', fakeAsync(() => {
    let failure: any;
    service.sendMail(data).subscribe({ error: error => failure = error });
    const request = http.expectOne(endpoint);
    tick(30000);
    expect(failure?.name).toBe('TimeoutError'); expect(request.cancelled).toBeTrue();
    http.expectNone(endpoint);
  }));
});

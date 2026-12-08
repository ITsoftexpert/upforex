import { NgSelectModule } from '@ng-select/ng-select';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { NO_ERRORS_SCHEMA, Pipe, PipeTransform } from '@angular/core';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { contactPhone, PHONE_COUNTRIES } from 'src/app/core/config/phone-countries';
import { NativePageLoader } from 'src/app/core/services/native-page.loader';
import { NATIVE_I18N_VERSION } from 'src/app/core/config/i18n-coverage';
import { contentKey } from 'src/app/core/config/content-keys';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject } from 'rxjs';
import { ReCaptchaV3Service } from 'ng-recaptcha-2';
import { ToastrService } from 'ngx-toastr';
import { Store } from 'src/app/Store/store';
import { SendmailService } from 'src/services/sendmail.service';
import { ContactUsComponent } from './contact-us.component';

describe('Contact form submission', () => {
  let component: ContactUsComponent;
  let captcha: Subject<string>;
  let delivery: Subject<any>;
  let recaptcha: jasmine.SpyObj<ReCaptchaV3Service>;
  let mail: jasmine.SpyObj<SendmailService>;
  let toastr: jasmine.SpyObj<ToastrService>;
  let store: jasmine.SpyObj<Store>;
  const input = { fullName: 'Contact Visitor', email: 'visitor@example.test', phoneCountry: 'IN', phone: '98765 43210', subject: 'Existing subject', message: 'First paragraph.\n\nSecond paragraph.' };

  beforeEach(() => {
    captcha = new Subject<string>();
    delivery = new Subject<any>();
    recaptcha = jasmine.createSpyObj('ReCaptchaV3Service', ['execute']);
    recaptcha.execute.and.returnValue(captcha);
    mail = jasmine.createSpyObj('SendmailService', ['sendMail']);
    mail.sendMail.and.returnValue(delivery);
    toastr = jasmine.createSpyObj('ToastrService', ['success', 'error']);
    store = jasmine.createSpyObj('Store', ['s3BaseUrl', 'contactUsData', 'setContactUsData']);
    store.s3BaseUrl.and.returnValue('');
    store.contactUsData.and.returnValue(null);
    component = new ContactUsComponent(mail, toastr, store, recaptcha);
    component.contactForm.setValue(input);
  });

  afterEach(() => component.ngOnDestroy());


  for (const field of ['fullName', 'email', 'phone', 'phoneCountry']) {
    it('requires ' + field + ' before CAPTCHA or sending', () => {
      component.contactForm.patchValue({ [field]: '' }); component.onSubmit();
      expect(component.contactForm.invalid).toBeTrue();
      expect(recaptcha.execute).not.toHaveBeenCalled(); expect(mail.sendMail).not.toHaveBeenCalled();
    });
  }

  it('rejects invalid phone formats and lengths for the selected country', () => {
    for (const phone of ['letters only', '12345', '0000000000', '+441234567890']) {
      component.contactForm.patchValue({ phoneCountry: 'IN', phone }); component.onSubmit();
      expect(component.contactForm.hasError('phoneInvalid')).toBeTrue();
    }
    expect(recaptcha.execute).not.toHaveBeenCalled();
  });

  it('revalidates when the country changes and includes its prefix in the actual mail body', () => {
    component.contactForm.patchValue({ phoneCountry: 'AE', phone: '50 123 4567' });
    expect(component.contactForm.valid).toBeTrue(); component.onSubmit(); captcha.next('fresh-token');
    const data = mail.sendMail.calls.mostRecent().args[0];
    expect(data.countryCode).toBe('+971'); expect(data.phoneNo).toBe('501234567');
    expect(data.message).toBe(input.message + '\n\nPhone: +971501234567');
  });

  it('rejects invalid programmatic submits before requesting a CAPTCHA', () => {
    component.contactForm.patchValue({ email: 'invalid' });
    component.onSubmit();
    expect(recaptcha.execute).not.toHaveBeenCalled();
    expect(mail.sendMail).not.toHaveBeenCalled();
    expect(component.contactForm.touched).toBeTrue();
  });

  it('rejects whitespace-only required fields', () => {
    component.contactForm.patchValue({ fullName: '   ', subject: '  ', message: '\n ' });
    component.onSubmit();
    expect(recaptcha.execute).not.toHaveBeenCalled();
    expect(mail.sendMail).not.toHaveBeenCalled();
  });

  it('blocks duplicate submits during both CAPTCHA and HTTP requests', () => {
    component.onSubmit();
    expect(component.isLoading).toBeTrue();
    component.onSubmit();
    expect(recaptcha.execute).toHaveBeenCalledTimes(1);
    captcha.next('single-use-token');
    component.onSubmit();
    expect(mail.sendMail).toHaveBeenCalledTimes(1);
    expect(recaptcha.execute).toHaveBeenCalledTimes(1);
  });

  it('preserves the backend action and payload, including message paragraphs', () => {
    component.initialValue = 'Ms.';
    component.contactForm.patchValue({ fullName: '  Contact Visitor  ', subject: '  Existing subject  ' });
    component.onSubmit();
    captcha.next('single-use-token');
    captcha.next('unexpected-second-token');
    expect(recaptcha.execute).toHaveBeenCalledWith('contact_form_submit');
    expect(mail.sendMail).toHaveBeenCalledOnceWith({ fullName: 'Ms. Contact Visitor', email: input.email, countryCode: '+91', phoneNo: '9876543210', subject: input.subject, message: input.message + '\n\nPhone: +919876543210', recaptchaToken: 'single-use-token' });
  });

  it('resets the form only after explicit API success', fakeAsync(() => {
    component.onSubmit();
    captcha.next('single-use-token');
    delivery.next({ status: true, message: 'Mail sent.' });
    delivery.complete();
    expect(toastr.success).toHaveBeenCalledOnceWith('Mail Sent!!');
    expect(component.contactForm.get('message')?.value).toBeFalsy();
    expect(component.contactForm.pristine).toBeTrue();
    expect(component.isLoading).toBeFalse();
    expect(component.buttonName).toBe('Mail Sent!!');
    tick(2000);
    expect(component.buttonName).toBe('Send Message');
  }));

  for (const body of [{ status: false, message: 'Delivery rejected' }, { message: 'Ambiguous response' }, null]) {
    it('preserves input and does not claim delivery for ' + JSON.stringify(body), () => {
      component.onSubmit(); captcha.next('single-use-token'); delivery.next(body); delivery.complete();
      expect(toastr.success).not.toHaveBeenCalled();
      expect(toastr.error).toHaveBeenCalled();
      expect(component.contactForm.getRawValue()).toEqual(input);
      expect(component.isLoading).toBeFalse();
    });
  }

  it('keeps all fields after HTTP 500 and provides the support alternative without exposing SMTP details', () => {
    component.onSubmit(); captcha.next('single-use-token');
    delivery.error(new HttpErrorResponse({ status: 500, statusText: 'OK', error: { status: false, message: 'Invalid login: 535 SMTP internal authentication detail' } }));
    expect(component.contactForm.getRawValue()).toEqual(input);
    expect(component.isLoading).toBeFalse();
    expect(toastr.success).not.toHaveBeenCalled();
    const message = toastr.error.calls.mostRecent().args[0] || '';
    expect(message).toContain('support@upforex.com');
    expect(message).not.toContain('535');
    expect(message).not.toContain('Http failure');
  });

  it('reports CAPTCHA failure and releases the form without submitting', () => {
    component.onSubmit(); captcha.error(new Error('CAPTCHA failed'));
    expect(component.isLoading).toBeFalse();
    expect(mail.sendMail).not.toHaveBeenCalled();
    expect(toastr.error).toHaveBeenCalled();
    expect(component.contactForm.getRawValue()).toEqual(input);
  });

  it('does not post an empty CAPTCHA token', () => {
    component.onSubmit(); captcha.next('');
    expect(mail.sendMail).not.toHaveBeenCalled();
    expect(toastr.error).toHaveBeenCalled();
    expect(component.isLoading).toBeFalse();
  });

  it('times out a stalled CAPTCHA and allows another attempt with a fresh token', fakeAsync(() => {
    component.onSubmit(); tick(15000);
    expect(component.isLoading).toBeFalse();
    expect(toastr.error).toHaveBeenCalled();
    expect(mail.sendMail).not.toHaveBeenCalled();
    recaptcha.execute.and.returnValue(new Subject<string>());
    component.onSubmit();
    expect(recaptcha.execute).toHaveBeenCalledTimes(2);
  }));

  it('handles a synchronous CAPTCHA loader error', () => {
    recaptcha.execute.and.throwError('Loader unavailable');
    expect(() => component.onSubmit()).not.toThrow();
    expect(toastr.error).toHaveBeenCalled();
    expect(component.isLoading).toBeFalse();
  });

  it('cancels pending CAPTCHA work when the page is destroyed', () => {
    component.onSubmit(); component.ngOnDestroy(); captcha.next('late-token');
    expect(mail.sendMail).not.toHaveBeenCalled();
    expect(store.setContactUsData).toHaveBeenCalledWith(null);
  });
});


describe('International contact phone format', () => {
  for (const [country, number, expected] of [
    ['IN', '98765 43210', '+919876543210'], ['IN', '+91 98765 43210', '+919876543210'],
    ['AE', '050 123 4567', '+971501234567'], ['GB', '07700 900123', '+447700900123'],
    ['US', '(202) 555-0123', '+12025550123'], ['CA', '416-555-0123', '+14165550123'],
  ]) {
    it('normalizes ' + country + ' ' + number + ' without duplicating its calling code', () => {
      expect(contactPhone(country, number)?.international).toBe(expected);
    });
  }
  it('keeps a unique local selector inventory without runtime country requests', () => {
    expect(PHONE_COUNTRIES.length).toBe(245);
    expect(new Set(PHONE_COUNTRIES.map(country => country.iso2)).size).toBe(245);
    expect(PHONE_COUNTRIES.every(country => /^\+[1-9]\d{0,2}$/.test(country.callingCode))).toBeTrue();
    expect(contactPhone('ZZ', '9876543210')).toBeUndefined();
    expect(contactPhone('IN', '9876543210123456789')).toBeUndefined();
  });
});

@Pipe({ name: 'localize', standalone: false })
class ContactTestLocalizePipe implements PipeTransform { transform(value: string): string { return value; } }

describe('Contact form rendered controls', () => {
  let fixture: ComponentFixture<ContactUsComponent>;
  let recaptcha: jasmine.SpyObj<ReCaptchaV3Service>;
  beforeEach(async () => {
    recaptcha = jasmine.createSpyObj('ReCaptchaV3Service', ['execute']);
    recaptcha.execute.and.returnValue(new Subject<string>());
    TestBed.configureTestingModule({
      imports: [CommonModule, ReactiveFormsModule, NgSelectModule], declarations: [ContactUsComponent, ContactTestLocalizePipe],
      schemas: [NO_ERRORS_SCHEMA], providers: [
        { provide: ReCaptchaV3Service, useValue: recaptcha },
        { provide: SendmailService, useValue: jasmine.createSpyObj('mail', ['sendMail']) },
        { provide: ToastrService, useValue: jasmine.createSpyObj('toastr', ['success', 'error']) },
        { provide: Store, useValue: { s3BaseUrl: () => '', contactUsData: () => null, setContactUsData: () => {} } },
      ],
    });
    await TestBed.compileComponents(); fixture = TestBed.createComponent(ContactUsComponent); fixture.detectChanges();
  });
  afterEach(() => fixture.destroy());

  it('renders required name, email, phone and country-code controls using the existing form', () => {
    const page: HTMLElement = fixture.nativeElement;
    for (const id of ['full-name', 'email', 'phone']) expect(page.querySelector('#' + id)?.hasAttribute('required')).toBeTrue();
    expect(page.querySelector<HTMLInputElement>('#phone')?.type).toBe('tel');
    expect(page.querySelector<HTMLInputElement>('#phone')?.autocomplete).toBe('tel-national');
    expect(page.querySelector('ng-select')?.hasAttribute('required')).toBeTrue();
    expect(page.querySelector('ng-select .ng-placeholder')?.textContent).toContain('Country');
    expect(fixture.componentInstance.countryOptions.length).toBe(245);
    expect(fixture.componentInstance.countryOptions.find(option => option.iso2 === 'IN')?.name).toBe('India');
    const picker = page.querySelector<HTMLElement>('ng-select .ng-select-container')!;
    picker.dispatchEvent(new MouseEvent('mousedown', {bubbles:true})); fixture.detectChanges();
    expect(page.querySelector('ng-dropdown-panel')).not.toBeNull();
    fixture.componentInstance.contactForm.patchValue({phoneCountry:'IN'}); fixture.detectChanges();
    expect(page.querySelector('.country-selected')?.textContent?.trim()).toBe('+91');
    expect(getComputedStyle(page.querySelector('ng-select .ng-placeholder')!).display).toBe('none');
    fixture.componentInstance.contactForm.patchValue({phoneCountry:''}); fixture.detectChanges();
    expect(getComputedStyle(page.querySelector('ng-select .ng-placeholder')!).display).not.toBe('none');
  });

  it('enables submission only after the actual required controls are valid', () => {
    const component = fixture.componentInstance, button: HTMLButtonElement = fixture.nativeElement.querySelector('button[type="submit"]');
    component.contactForm.setValue({ fullName: 'Contact Visitor', email: 'visitor@example.test', phoneCountry: 'IN', phone: '', subject: 'Existing subject', message: 'Existing message' });
    fixture.detectChanges(); expect(button.disabled).toBeTrue();
    component.contactForm.patchValue({ phone: '9876543210' }); fixture.detectChanges(); expect(button.disabled).toBeFalse();
    button.click(); fixture.detectChanges(); expect(recaptcha.execute).toHaveBeenCalledTimes(1); expect(button.disabled).toBeTrue();
  });
});

describe('Updated contact catalog cache revision', () => {
  it('requests the revised contact chunk while retaining existing other-page URLs', async () => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    const loader = TestBed.inject(NativePageLoader), http = TestBed.inject(HttpTestingController);
    const contact = loader.load('hi', '/contact-us');
    http.expectOne('/assets/i18n/native/' + NATIVE_I18N_VERSION + '/hi/' + contentKey('/contact-us') + '.json?v=country-ui-20261208').flush({ __nativeI18nVersion: NATIVE_I18N_VERSION, __nativePage: '/contact-us', __nativeSourceKeys: [], COPY: {} });
    await contact;
    const other = loader.load('hi', '/about-us');
    http.expectOne('/assets/i18n/native/' + NATIVE_I18N_VERSION + '/hi/' + contentKey('/about-us') + '.json').flush({ __nativeI18nVersion: NATIVE_I18N_VERSION, __nativePage: '/about-us', __nativeSourceKeys: [], COPY: {} });
    await other; http.verify();
  });
});

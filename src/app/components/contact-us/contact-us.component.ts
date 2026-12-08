import { TranslateService } from '@ngx-translate/core';
import { Component, OnDestroy, Optional } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ReCaptchaV3Service } from 'ng-recaptcha-2';
import { ToastrService } from 'ngx-toastr';
import { catchError, defer, finalize, Subscription, switchMap, take, throwError, timeout } from 'rxjs';
import { Store } from 'src/app/Store/store';
import { SendmailService } from 'src/services/sendmail.service';
import { contactPhone, PHONE_COUNTRIES } from 'src/app/core/config/phone-countries';

const CAPTCHA_UNAVAILABLE = 'CONTACT_CAPTCHA_UNAVAILABLE';
const DELIVERY_UNCONFIRMED = 'We could not confirm your message was sent. Please try again later or email support@upforex.com.';

@Component({
  standalone: false,
  selector: 'app-contact-us',
  templateUrl: './contact-us.component.html',
  styleUrls: ['./contact-us.component.scss'],
})
export class ContactUsComponent implements OnDestroy {
  s3URL!: string;
  private submission?: Subscription;
  private resetButtonTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private mailService: SendmailService,
    private toastr: ToastrService,
    private store: Store,
    private recaptchaV3Service: ReCaptchaV3Service,
    @Optional() private translations?: TranslateService
  ) {
    this.s3URL = this.store.s3BaseUrl();
  }

  buttonName = 'Send Message';
  isLoading = false;
  private countryLanguage = '';
  private localizedCountries: {iso2: string; callingCode: string; name: string; searchLabel: string}[] = [];
  get countryOptions() {
    const language = this.translations?.currentLang || 'en';
    if (this.countryLanguage !== language) {
      const names = new Intl.DisplayNames([language], {type: 'region'});
      this.localizedCountries = PHONE_COUNTRIES.map(country => {
        const name = names.of(country.iso2) || country.iso2;
        return {...country, name, searchLabel: `${name} ${country.iso2} ${country.callingCode}`};
      }).sort((a, b) => a.name.localeCompare(b.name, language));
      this.countryLanguage = language;
    }
    return this.localizedCountries;
  }
  contactForm: FormGroup = new FormGroup({
    fullName: new FormControl('', [Validators.required, Validators.pattern(/\S/)]),
    email: new FormControl('', [Validators.required, Validators.email]),
    phoneCountry: new FormControl('', [Validators.required]),
    phone: new FormControl('', [Validators.required]),
    subject: new FormControl(this.store?.contactUsData()?.subject ?? '', [
      Validators.required, Validators.pattern(/\S/),
    ]),
    message: new FormControl(this.store?.contactUsData()?.message ?? '', [
      Validators.required, Validators.pattern(/\S/),
    ]),
  }, { validators: group => {
    const country = group.get('phoneCountry')?.value;
    const phone = group.get('phone')?.value;
    return country && phone && !contactPhone(country, phone) ? { phoneInvalid: true } : null;
  } });

  initialValue = 'Mr.';
  changeSelect(event: Event) {
    this.initialValue = (event.target as HTMLSelectElement).value || 'Mr.';
  }
  initials = ['Mr.', 'Mrs.', 'Miss', 'Ms.'];

  onSubmit() {
    if (this.isLoading) return;
    this.contactForm.markAllAsTouched();
    if (this.contactForm.invalid) return;

    const values = this.contactForm.getRawValue();
    const phone = contactPhone(values.phoneCountry, values.phone);
    if (!phone) return;
    const message = {
      fullName: `${this.initialValue} ${values.fullName.trim()}`,
      email: values.email.trim(),
      subject: values.subject.trim(),
      countryCode: phone.countryCode,
      phoneNo: phone.phoneNo,
      // The existing mailer renders message only; retain the phone in that email too.
      message: `${values.message}\n\nPhone: ${phone.international}`,
    };
    clearTimeout(this.resetButtonTimer);
    this.buttonName = 'Send Message';
    // Lock the complete attempt, including CAPTCHA, to prevent duplicate mail.
    this.isLoading = true;
    this.submission = defer(() => this.recaptchaV3Service.execute('contact_form_submit')).pipe(
      take(1),
      timeout(15000),
      catchError(() => throwError(() => new Error(CAPTCHA_UNAVAILABLE))),
      switchMap(token => {
        if (!token?.trim()) return throwError(() => new Error(CAPTCHA_UNAVAILABLE));
        return this.mailService.sendMail({ ...message, recaptchaToken: token });
      }),
      take(1),
      finalize(() => { this.isLoading = false; })
    ).subscribe({
      next: response => {
        if (response?.status !== true) {
          this.toastr.error(DELIVERY_UNCONFIRMED);
          return;
        }
        this.buttonName = 'Mail Sent!!';
        this.toastr.success('Mail Sent!!');
        this.contactForm.reset({ fullName: '', email: '', phoneCountry: '', phone: '', subject: '', message: '' });
        this.resetButtonTimer = setTimeout(() => { this.buttonName = 'Send Message'; }, 2000);
      },
      error: error => {
        // Keep all input after failure; never expose raw SMTP credentials/errors.
        let message = DELIVERY_UNCONFIRMED;
        if (error instanceof Error && error.message === CAPTCHA_UNAVAILABLE) {
          message = 'Verification could not be completed. Please try again.';
        } else if (error instanceof HttpErrorResponse && error.status === 400 &&
          /recaptcha/i.test(error.error?.message || '')) {
          message = 'reCAPTCHA verification failed. Please try again.';
        } else if (error instanceof HttpErrorResponse && error.status === 429) {
          message = 'Too many requests. Please wait and try again.';
        }
        this.toastr.error(message);
      },
    });
  }

  ngOnDestroy(): void {
    this.submission?.unsubscribe();
    clearTimeout(this.resetButtonTimer);
    this.store.setContactUsData(null);
  }
}

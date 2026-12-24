import { FaqComponent } from './faq.component';
import { FAQ_ITEMS } from './faq.data';
import { NativeTranslationService } from '../../../core/services/native-translation.service';
import { TranslateService } from '@ngx-translate/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject } from 'rxjs';

describe('Approved FAQ interactions and structured data', () => {
 let component: FaqComponent;
 let page: Document;
 let language: Subject<unknown>;
 let fragment: Subject<string>;
 let router: {url: string; navigateByUrl: jasmine.Spy};
 beforeEach(() => {
  page = document.implementation.createHTMLDocument('FAQ');
  language = new Subject(); fragment = new Subject();
  router = {url:'/ar/resources/faq', navigateByUrl:jasmine.createSpy('navigateByUrl').and.resolveTo(true)};
  component = new FaqComponent({translate:(v:string)=>v} as NativeTranslationService,
   {currentLang:'en',onLangChange:language} as unknown as TranslateService,
   page, 'browser', {fragment} as unknown as ActivatedRoute, router as unknown as Router);
  component.ngOnInit();
 });
 afterEach(()=>component.ngOnDestroy());
 it('publishes all 25 complete answers as valid plain-text FAQ schema',()=>{
  const schema=JSON.parse(page.getElementById('upforex-faq-schema')!.textContent!);
  expect(schema['@type']).toBe('FAQPage');
  expect(schema.mainEntity.length).toBe(25);
  expect(schema.mainEntity[0].acceptedAnswer.text).toContain('client.upforex.live');
  expect(schema.mainEntity[21].acceptedAnswer.text).toContain('GB25204570');
  expect(schema.mainEntity[21].acceptedAnswer.text).toContain('20200000350');
  expect(schema.mainEntity.every((q:any)=>q.name && q.acceptedAnswer.text && !/<a\b/.test(q.acceptedAnswer.text))).toBeTrue();
  language.next({});
  expect(page.querySelectorAll('#upforex-faq-schema').length).toBe(1);
 });
 it('filters answer text and expands only visible results within a category',()=>{
  expect(component.visibleCount).toBe(25);
  component.selectCategory('funding');
  expect(component.visibleCount).toBe(4);
  component.updateSearch({target:{value:'15 minutes'}} as unknown as Event);
  expect(component.visibleCount).toBe(1);
  expect(component.isOpen('q10')).toBeTrue();
  component.toggleAll();
  expect(component.isOpen('q10')).toBeFalse();
  component.toggleAll();
  expect(component.allExpanded).toBeTrue();
  component.selectCategory('funding');
  expect(component.selectedCategory).toBe('all');
 });
 it('escapes search text and preserves approved link destinations when highlighting',()=>{
  component.search='<img src=x onerror=alert(1)>';
  expect(component.highlight(component.search)).not.toContain('<img');
  component.search='[.*+?';
  expect(()=>component.highlight('hello [.*+?')).not.toThrow();
  component.search='support';
  const html=component.answer(FAQ_ITEMS[23]);
  const wrapper=page.createElement('div'); wrapper.innerHTML=html;
  expect(wrapper.querySelector('mark')!.textContent).toBe('support');
  expect(wrapper.querySelector('a')!.getAttribute('href')).toBe('mailto:support@upforex.com');
  expect(wrapper.querySelectorAll('script').length).toBe(0);
 });
 it('opens shared answers and routes the chat fallback in the current language',()=>{
  component.ngAfterViewInit();
  component.selectCategory('funding'); component.search='unmatched';
  fragment.next('q25');
  expect(component.visibleCount).toBe(25);
  expect(component.isOpen('q25')).toBeTrue();
  component.openChat();
  expect(router.navigateByUrl).toHaveBeenCalledWith('/ar/contact-us');
 });
});

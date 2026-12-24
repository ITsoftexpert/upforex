import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { AfterViewInit, Component, Inject, OnDestroy, OnInit, PLATFORM_ID, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { NativeTranslationService } from '../../../core/services/native-translation.service';
import { FAQ_CATEGORIES, FAQ_ITEMS } from './faq.data';

@Component({ standalone: false, selector: 'app-faq', templateUrl: './faq.component.html', styleUrls: ['./faq.component.scss'], encapsulation: ViewEncapsulation.None })
export class FaqComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly faqs = FAQ_ITEMS;
  readonly categories = FAQ_CATEGORIES;
  search = '';
  selectedCategory = 'all';
  private readonly opened = new Set<string>();
  private readonly subscriptions = new Subscription();
  private readonly answerCache = new Map<string, string>();
  private readonly schemaId = 'upforex-faq-schema';

  constructor(public readonly native: NativeTranslationService, private translations: TranslateService,
    @Inject(DOCUMENT) private document: Document, @Inject(PLATFORM_ID) private platform: Object,
    private route: ActivatedRoute, private router: Router) {}

  ngOnInit(): void {
    this.writeSchema();
    this.subscriptions.add(this.translations.onLangChange.subscribe(() => { this.answerCache.clear(); this.writeSchema(); }));
  }
  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platform)) return;
    this.subscriptions.add(this.route.fragment.subscribe(fragment => {
      if (!fragment || !this.faqs.some(faq => faq.id === fragment)) return;
      this.search = ''; this.selectedCategory = 'all'; this.opened.add(fragment);
      this.document.defaultView?.setTimeout(() => this.document.getElementById(fragment)?.scrollIntoView({ block: 'center', behavior: this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 0);
    }));
  }
  ngOnDestroy(): void { this.subscriptions.unsubscribe(); this.document.getElementById(this.schemaId)?.remove(); }
  categoryCount(id: string): number { return this.faqs.filter(faq => faq.category === id).length; }
  categoryVisible(id: string): boolean { return this.faqs.some(faq => faq.category === id && this.matches(faq)); }
  get visibleCount(): number { return this.faqs.filter(faq => this.matches(faq)).length; }
  get allExpanded(): boolean { const visible = this.faqs.filter(faq => this.matches(faq)); return !!visible.length && visible.every(faq => this.isOpen(faq.id)); }
  isOpen(id: string): boolean { return this.opened.has(id); }
  toggle(id: string): void { this.isOpen(id) ? this.opened.delete(id) : this.opened.add(id); }
  toggleAll(): void { const expand = !this.allExpanded; for (const faq of this.faqs.filter(faq => this.matches(faq))) expand ? this.opened.add(faq.id) : this.opened.delete(faq.id); }
  selectCategory(id: string): void { this.selectedCategory = this.selectedCategory === id ? 'all' : id; this.expandSearchResults(); }
  updateSearch(event: Event): void { this.search = (event.target as HTMLInputElement).value; this.answerCache.clear(); this.expandSearchResults(); }
  private expandSearchResults(): void { if (this.search.trim()) for (const faq of this.faqs.filter(faq => this.matches(faq))) this.opened.add(faq.id); }
  matches(faq: typeof FAQ_ITEMS[number]): boolean {
    if (this.selectedCategory !== 'all' && this.selectedCategory !== faq.category) return false;
    const query = this.search.trim().toLocaleLowerCase();
    return !query || (this.native.translate(faq.question) + ' ' + this.plain(this.native.translate(faq.answer))).toLocaleLowerCase().includes(query);
  }
  private plain(html: string): string { const element = this.document.createElement('div'); element.innerHTML = html; return (element.textContent || '').replace(/\s+/g, ' ').trim(); }
  highlight(text: string): string {
    const safe = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const query = this.search.trim(); if (!query) return safe(text);
    const expression = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let result = '', start = 0; for (const match of text.matchAll(expression)) { const at = match.index!; result += safe(text.slice(start, at)) + '<mark>' + safe(match[0]) + '</mark>'; start = at + match[0].length; }
    return result + safe(text.slice(start));
  }
  answer(faq: typeof FAQ_ITEMS[number]): string {
    const key = (this.translations.currentLang || 'en') + ':' + faq.id + ':' + this.search;
    const cached = this.answerCache.get(key); if (cached !== undefined) return cached;
    const html = this.native.translate(faq.answer); if (!this.search.trim()) { this.answerCache.set(key, html); return html; }
    const element = this.document.createElement('div'); element.innerHTML = html;
    const texts: Node[] = []; const visit = (node: Node) => { if (node.nodeType === 3) texts.push(node); else Array.from(node.childNodes).forEach(visit); }; visit(element);
    for (const node of texts) { const span = this.document.createElement('span'); span.innerHTML = this.highlight(node.textContent || ''); node.parentNode?.replaceChild(span, node); }
    this.answerCache.set(key, element.innerHTML); return element.innerHTML;
  }
  openChat(): void {
    const win = this.document.defaultView as (Window & { Tawk_API?: { maximize?: () => void } }) | null;
    if (win?.Tawk_API?.maximize) win.Tawk_API.maximize(); else {
      const prefix = this.router.url.match(/^\/(hi|ar|fr|es|de|zh-cn|zh-tw|ja|pt|ru)(?:\/|$)/)?.[1];
      void this.router.navigateByUrl((prefix ? '/' + prefix : '') + '/contact-us');
    }
  }
  private writeSchema(): void {
    const schema = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: this.faqs.map(faq => ({ '@type': 'Question', name: this.native.translate(faq.question), acceptedAnswer: { '@type': 'Answer', text: this.plain(this.native.translate(faq.answer)) } })) };
    let script = this.document.getElementById(this.schemaId) as HTMLScriptElement | null;
    if (!script) { script = this.document.createElement('script'); script.id = this.schemaId; script.type = 'application/ld+json'; this.document.head.appendChild(script); }
    script.textContent = JSON.stringify(schema).replace(/</g, '\\u003c');
  }
}

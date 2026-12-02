import { Injectable } from '@angular/core';
import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, catchError, defer, from, map, throwError } from 'rxjs';
import { publicBlogStore, PublicCmsError } from '../../../../server/public-blog-store';
@Injectable()
export class ServerPublicBlogInterceptor implements HttpInterceptor {
  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (req.method !== 'GET' || !/^\/api\/public\/blogs(?:\/|\?|$)/.test(req.urlWithParams)) return next.handle(req);
    return defer(() => {
      const url = new URL(req.urlWithParams, 'https://www.upforex.com');
      return from(publicBlogStore().readWithRefresh(url.pathname.slice('/api/public/blogs'.length), url.searchParams)).pipe(
        map(body => new HttpResponse({ status: 200, body, url: req.urlWithParams })),
        catchError((error: unknown) => throwError(() => new HttpErrorResponse({ status: error instanceof PublicCmsError ? error.status : 503, url: req.urlWithParams,
          error: { status: false, data: null, message: error instanceof Error ? error.message : 'Public articles unavailable' } })))
      );
    });
  }
}

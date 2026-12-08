/**
 * @file
 * Big, centred "Loading…" overlay for links that open an AJAX dialog.
 *
 * Core gives every .use-ajax link the small inline throbber, appended right
 * after the link. On an event card that is a tiny spinner beside the title,
 * easy to miss, so a slow popup looks like a click that did nothing. Any AJAX
 * request whose triggering element opens a dialog (data-dialog-type: event
 * cards on /calendar/upcoming and /home, FullCalendar events, "+N more",
 * "Add location") switches to core's fullscreen progress type instead, and
 * this file restyles that into a dimmed backdrop with a large spinner and a
 * message. Forms and other AJAX keep core's inline throbber.
 *
 * Core reads no data-progress-type attribute from .use-ajax links
 * (Drupal.ajax.bindAjaxLinks hard-codes 'throbber'), hence the beforeSend
 * wrapper. Core appends the fullscreen element to <body> and removes it on
 * success or error, so nothing here has to clean up.
 */
((Drupal) => {
  // Event popups (/calendar/event/{nid}/{delta}) are fetched with GET instead
  // of core's default POST, so the page cache can keep them for anonymous
  // visitors -- it never stores POST responses. The server side is
  // apc_calendar's EventPopupModalRenderer, which returns a cacheable
  // response for exactly this route. Done here rather than with a
  // data-ajax-http-method attribute because three different places create
  // these requests: event cards (/calendar/upcoming, /home), FullCalendar's
  // own links, and the "+N more" popover (more-popover-dialog.js).
  // beforeSerialize() runs right before $.ajax(this.options), after the
  // ajax_page_state fields are added, so jQuery moves all of them into the
  // query string.
  const popupUrl = /\/calendar\/event\/\d+\/\d+(?:[?#]|$)/;
  const originalBeforeSerialize = Drupal.Ajax.prototype.beforeSerialize;

  Drupal.Ajax.prototype.beforeSerialize = function beforeSerialize(
    element,
    options,
  ) {
    originalBeforeSerialize.call(this, element, options);
    if (options && popupUrl.test(options.url || '')) {
      options.method = 'GET';
      options.type = 'GET';
    }
  };

  const originalBeforeSend = Drupal.Ajax.prototype.beforeSend;

  Drupal.Ajax.prototype.beforeSend = function beforeSend(xhr, options) {
    const el = this.element;
    if (
      this.progress &&
      this.progress.type === 'throbber' &&
      el &&
      el.nodeType === 1 &&
      el.matches('[data-dialog-type]')
    ) {
      this.progress = { type: 'fullscreen' };
    }
    return originalBeforeSend.call(this, xhr, options);
  };

  Drupal.theme.ajaxProgressIndicatorFullscreen = () =>
    `<div class="ajax-progress ajax-progress-fullscreen apc-loading" role="status" aria-live="polite">
      <div class="apc-loading__box">
        <span class="apc-loading__spinner" aria-hidden="true"></span>
        <span class="apc-loading__text">${Drupal.t('Loading…')}</span>
      </div>
    </div>`;
})(Drupal);

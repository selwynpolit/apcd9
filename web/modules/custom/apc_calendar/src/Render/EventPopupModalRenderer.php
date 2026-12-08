<?php

declare(strict_types=1);

namespace Drupal\apc_calendar\Render;

use Drupal\Core\Ajax\OpenModalDialogCommand;
use Drupal\Core\Cache\CacheableAjaxResponse;
use Drupal\Core\Cache\CacheableMetadata;
use Drupal\Core\Render\MainContent\ModalRenderer;
use Drupal\Core\Routing\RouteMatchInterface;
use Symfony\Component\HttpFoundation\Request;

/**
 * Modal renderer that lets the page cache store event popups.
 *
 * Replaces core's main_content_renderer.modal (see apc_calendar.services.yml)
 * but only changes anything for a GET of the event popup route
 * (apc_calendar.event_popup); every other modal goes to core's renderer.
 *
 * Core's ModalRenderer returns a plain AjaxResponse, which carries no
 * cacheability, so neither the page cache nor the dynamic page cache will
 * keep it -- every popup click is a full Drupal bootstrap and render, which on
 * shared hosting under load took 2-12 s. The popup links are sent as GET (see
 * apc_brown/js/ajax-loading.js), and this returns a CacheableAjaxResponse
 * carrying the rendered popup's own cacheability (node, location, media and
 * tag cache tags, plus the session/permission contexts EventPopupController
 * adds for managers), so:
 * - anonymous visitors get it from the page cache on a repeat click, keyed by
 *   the full URL, which includes the ajax_page_state the response's library
 *   commands depend on;
 * - an edit to the event or anything it references clears it by tag.
 *
 * The rendering itself is ModalRenderer::renderResponse() line for line; only
 * the response class and the added cacheability differ.
 */
class EventPopupModalRenderer extends ModalRenderer {

  /**
   * {@inheritdoc}
   */
  public function renderResponse(array $main_content, Request $request, RouteMatchInterface $route_match) {
    if ($route_match->getRouteName() !== 'apc_calendar.event_popup' || !$request->isMethodCacheable()) {
      return parent::renderResponse($main_content, $request, $route_match);
    }

    $response = new CacheableAjaxResponse();

    // renderRoot() bubbles the children's cacheability and attachments up
    // into $main_content['#cache'] / ['#attached'], read below.
    $content = $this->renderer->renderRoot($main_content);

    $main_content['#attached']['library'][] = 'core/drupal.dialog.ajax';
    $response->setAttachments($main_content['#attached']);

    $title = $this->getTitleAsStringable($main_content, $request, $route_match);
    $options = $this->getDialogOptions($request);
    $response->addCommand(new OpenModalDialogCommand($title, $content, $options));

    // The dialog width is baked into the command and comes from the query
    // string (the "+N more" popover asks for a narrower one than the cards),
    // so it must vary the dynamic page cache, which otherwise keys on the
    // route and _wrapper_format only. The page cache keys on the full URL.
    $response->addCacheableDependency(CacheableMetadata::createFromRenderArray($main_content));
    $response->getCacheableMetadata()->addCacheContexts(['url.query_args:dialogOptions']);

    return $response;
  }

}

<?php

/**
 * @file
 * Database side of the form tests. Run by forms/support.ts through
 * `drush php:script`; prints one line of JSON.
 *
 *   node <title>   What was saved for the event/photo with this exact title.
 *   term <name>    What was saved for the location with this exact name.
 *   cleanup        Delete everything whose name starts with "pwtest".
 *   reset-spam     Forget recent Honeypot failures by anonymous visitors. Every
 *                  local request comes from one address, so failures would
 *                  otherwise slow down the next run.
 *   make-suspect   Repeat the Honeypot failure just logged 6 times, so the
 *                  minimum wait is 5 minutes and any button is "too early".
 *   counts         Totals per entity type, plus leftover "pwtest" items.
 *   photo <path>   Draw a portrait test JPEG at this path.
 */

use Drupal\taxonomy\TermInterface;

if (getenv('IS_DDEV_PROJECT') !== 'true') {
  throw new \RuntimeException('Form test support only runs inside DDEV.');
}

const PWTEST_PREFIX = 'pwtest';

[$command, $argument] = array_pad($extra, 2, '');
$etm = \Drupal::entityTypeManager();

$find = static function (string $type, string $field, string $value, string $op = '=') use ($etm): array {
  $query = $etm->getStorage($type)->getQuery()->accessCheck(FALSE)->condition($field, $value, $op);
  $entities = $etm->getStorage($type)->loadMultiple($query->execute());
  // LIKE treats _ and % as wildcards and ignores case, so check again in PHP
  // before anything is deleted on the strength of this.
  return $op === '=' ? $entities : array_filter($entities, static fn($e) => stripos(
    $field === 'uri' ? basename((string) $e->get('uri')->value) : (string) $e->label(), PWTEST_PREFIX) === 0);
};

$leftovers = static fn(): array => [
  'node' => $find('node', 'title', PWTEST_PREFIX . '%', 'LIKE'),
  'taxonomy_term' => $find('taxonomy_term', 'name', PWTEST_PREFIX . '%', 'LIKE'),
  'media' => $find('media', 'name', PWTEST_PREFIX . '%', 'LIKE'),
  'file' => $find('file', 'filename', PWTEST_PREFIX . '%', 'LIKE'),
  'crop' => $find('crop', 'uri', '%/' . PWTEST_PREFIX . '%', 'LIKE'),
];

$describe_term = static fn(?TermInterface $term): ?array => $term ? [
  'tid' => (int) $term->id(),
  'name' => $term->label(),
  'published' => $term->isPublished(),
  'street' => $term->get('field_address')->address_line1 ?? NULL,
] : NULL;

switch ($command) {
  case 'node':
    $nodes = $find('node', 'title', $argument);
    if (count($nodes) > 1) {
      throw new \RuntimeException("More than one node is titled $argument");
    }
    $result = NULL;
    if ($node = reset($nodes)) {
      $result = [
        'nid' => (int) $node->id(),
        'type' => $node->bundle(),
        'published' => $node->isPublished(),
        'uid' => (int) $node->getOwnerId(),
      ];
      if ($node->bundle() === 'calendar_event') {
        $tz = new \DateTimeZone(\Drupal::config('system.date')->get('timezone.default'));
        $local = static fn($ts) => (new \DateTime('@' . $ts))->setTimezone($tz)->format('Y-m-d H:i');
        $result += [
          'body' => trim(strip_tags((string) $node->get('body')->value)),
          'dates' => array_map(static fn($d) => [$local($d['value']), $local($d['end_value'])], $node->get('field_event_date')->getValue()),
          'virtual' => (bool) $node->get('field_virtual')->value,
          // NULL means nobody answered, which is not the same as free.
          'charge' => $node->get('field_charge')->isEmpty() ? NULL : (bool) $node->get('field_charge')->value,
          'price' => $node->get('field_price')->value,
          'location' => $describe_term($node->get('field_location')->entity),
        ];
      }
      else {
        $media = $node->get('field_photo_image')->entity;
        $file = $media?->get('field_media_image')->entity;
        $crops = $file ? $find('crop', 'uri', $file->getFileUri()) : [];
        $crop = reset($crops);
        $size = $file ? getimagesize($file->getFileUri()) : NULL;
        $result += [
          'caption' => $node->get('field_caption')->value,
          'placement' => array_column($node->get('field_gallery_placement')->getValue(), 'value'),
          'file' => $file?->getFilename(),
          'size' => $size ? [$size[0], $size[1]] : NULL,
          'focal' => $crop && $size ? [100 * $crop->get('x')->value / $size[0], 100 * $crop->get('y')->value / $size[1]] : NULL,
        ];
      }
    }
    break;

  case 'term':
    $terms = $find('taxonomy_term', 'name', $argument);
    $result = $describe_term(reset($terms) ?: NULL);
    break;

  case 'cleanup':
    $result = [];
    // Nodes first: deleting a photo node also deletes its media and file.
    foreach (['node', 'taxonomy_term', 'media', 'crop', 'file'] as $type) {
      $entities = $leftovers()[$type];
      $etm->getStorage($type)->delete($entities);
      $result[$type] = count($entities);
    }
    break;

  case 'reset-spam':
    $result = \Drupal::database()->delete('honeypot_user')->condition('uid', 0)->execute();
    break;

  case 'make-suspect':
    // Copy the one failure already logged, which holds the tester's address.
    $db = \Drupal::database();
    $row = $db->select('honeypot_user', 'h')->fields('h', ['uid', 'hostname', 'timestamp'])
      ->condition('uid', 0)->execute()->fetchAssoc();
    for ($i = 0; $i < 6; $i++) {
      $db->insert('honeypot_user')->fields($row)->execute();
    }
    $result = TRUE;
    break;

  case 'counts':
    $result = ['leftover' => array_map('count', $leftovers())];
    foreach (['node', 'taxonomy_term', 'media', 'file', 'crop', 'smart_date_rule', 'path_alias', 'redirect'] as $type) {
      $result['total'][$type] = (int) $etm->getStorage($type)->getQuery()->accessCheck(FALSE)->count()->execute();
    }
    $result['spam_failures'] = (int) \Drupal::database()->select('honeypot_user')->condition('uid', 0)->countQuery()->execute()->fetchField();
    // Things a submission would set off if this site were set up differently.
    $result['index_now'] = (bool) \Drupal::config('simple_sitemap_engines.settings')->get('index_now_enabled');
    $result['sendmail'] = (string) ini_get('sendmail_path');
    break;

  case 'photo':
    $image = imagecreatetruecolor(900, 1600);
    imagefill($image, 0, 0, imagecolorallocate($image, 70, 120, 160));
    imagefilledellipse($image, 450, 400, 300, 300, imagecolorallocate($image, 240, 200, 80));
    $result = imagejpeg($image, $argument, 85);
    break;

  default:
    throw new \RuntimeException("Unknown command: $command");
}

print json_encode($result) . "\n";

import { deleteTestMails, drupal } from './support';

export default async function setup() {
  // Clear anything an interrupted earlier run left behind.
  await drupal('cleanup');
  await drupal('reset-spam');
  await deleteTestMails();
  const { index_now, sendmail } = await drupal('counts');
  if (index_now) throw new Error('IndexNow is on here: published test content would be announced to search engines.');
  if (!sendmail.includes('mailpit')) throw new Error(`Mail is not caught by Mailpit here (sendmail_path: ${sendmail}).`);
}

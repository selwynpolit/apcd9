import { deleteTestMails, drupal } from './support';

export default async function teardown() {
  await drupal('cleanup');
  await drupal('reset-spam');
  await deleteTestMails();
  const { leftover } = await drupal('counts');
  const left = Object.entries(leftover).filter(([, n]) => n);
  if (left.length) throw new Error(`Test content left behind: ${JSON.stringify(left)}`);
}

import { link } from '../components/styles.js';
import PublicLayout from '../layouts/PublicLayout.jsx';

export default function NotFoundPage() {
  return (
    <PublicLayout title="Page not found" description="This address does not match any page.">
      <a className={link} href="/">Go to the start page</a>
    </PublicLayout>
  );
}

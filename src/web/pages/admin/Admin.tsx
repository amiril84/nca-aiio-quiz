import { match } from '../../lib/router';
import { useTitle } from '../../components/ui';
import { Invitations } from './Invitations';
import { Users, UserDetail } from './Users';
import { Upload, UploadHistory } from './Upload';
import { Sets, Questions, QuestionDetail } from './Content';

const TABS: [string, string][] = [
  ['/admin/invitations', 'Invitations'], ['/admin/users', 'Users'], ['/admin/upload', 'Upload'],
  ['/admin/sets', 'Sets'], ['/admin/questions', 'Questions'], ['/admin/uploads', 'Upload history'],
];

export function Admin({ path }: { path: string }) {
  useTitle('Admin');
  let m: Record<string, string> | null;
  let body;
  if (path === '/admin' || path === '/admin/invitations') body = <Invitations />;
  else if (path === '/admin/users') body = <Users />;
  else if ((m = match('/admin/users/:id', path))) body = <UserDetail id={m.id} />;
  else if (path === '/admin/upload') body = <Upload />;
  else if (path === '/admin/uploads') body = <UploadHistory />;
  else if (path === '/admin/sets') body = <Sets />;
  else if (path === '/admin/questions') body = <Questions />;
  else if ((m = match('/admin/questions/:id', path))) body = <QuestionDetail id={m.id} />;
  else body = <p class="empty">Not found.</p>;
  return (
    <div class="wrap">
      <p class="kick" style={{ marginTop: '26px' }}>Admin</p>
      <nav class="admin-tabs" aria-label="Admin sections">
        {TABS.map(([href, label]) => <a href={href} class={path === href || (path.startsWith(href + '/') ) || (path === '/admin' && href === '/admin/invitations') ? 'on' : ''}>{label}</a>)}
      </nav>
      {body}
    </div>
  );
}

import { useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext.ts';
import { ScreenFrame } from '../frame/ScreenFrame.tsx';

/** まだ画面がない場所（後のユニットで作る画面を含む）。ルートごとのコード分割の例も兼ねる。 */
export default function NotFoundScreen() {
  const { me, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <ScreenFrame
      title="画面が見つかりません"
      userName={me.userName}
      onMenu={() => void navigate('/')}
      onLogout={() => void logout()}
      messages={[{ kind: 'warning', text: 'この画面はまだ用意されていません。' }]}
    >
      <p data-testid="not-found-body">メニューから、開きたい画面を選んでください。</p>
    </ScreenFrame>
  );
}

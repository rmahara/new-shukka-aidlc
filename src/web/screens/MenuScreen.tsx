import { useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext.ts';
import { ScreenFrame } from '../frame/ScreenFrame.tsx';
import { MENU_GROUPS } from './menuItems.ts';

const ROLE_LABELS = { administrator: '管理者', general: '一般' } as const;

/** S-1 メニュー。各項目は、Tab と Enter で選べるボタン（BR3.6）。 */
export function MenuScreen() {
  const { me, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <ScreenFrame
      title="生コン出荷管理"
      userName={me.userName}
      roleLabel={ROLE_LABELS[me.role]}
      showMenuButton={false}
      onMenu={() => void navigate('/')}
      onLogout={() => void logout()}
    >
      {MENU_GROUPS.map((group) => (
        <section key={group.title} className="menu-group" aria-labelledby={`menu-${group.title}`}>
          <h2 id={`menu-${group.title}`}>{group.title}</h2>
          <div className="menu-items">
            {group.items.map((item) => (
              <button
                key={item.id}
                type="button"
                className="btn"
                data-testid={`menu-item-${item.id}`}
                onClick={() => void navigate(item.path)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>
      ))}
    </ScreenFrame>
  );
}

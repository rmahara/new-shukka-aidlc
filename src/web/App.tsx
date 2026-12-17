import { lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router';
import { AuthGate } from './auth/AuthGate.tsx';
import { LoginScreen } from './screens/LoginScreen.tsx';
import { MenuScreen } from './screens/MenuScreen.tsx';

// ログイン画面とメニューは最初の塊に含め、そのほかの画面は、ルートごとに別の塊にする（NFR3.5）。
const NotFoundScreen = lazy(() => import('./screens/NotFoundScreen.tsx'));
// u3 マスタの 4 画面（S-6a〜S-6d）。ルートごとに別の塊にする。
const ContractsScreen = lazy(() => import('./master/ContractsScreen.tsx'));
const MixesScreen = lazy(() => import('./master/MixesScreen.tsx'));
const BinsScreen = lazy(() => import('./master/BinsScreen.tsx'));
const CompanyScreen = lazy(() => import('./master/CompanyScreen.tsx'));
// u4 出荷予定（S-2）。
const PlansScreen = lazy(() => import('./plan/PlansScreen.tsx'));
// u5 出荷実績（S-3）。
const SlipsScreen = lazy(() => import('./slip/SlipsScreen.tsx'));

// u6 動荷重（S-4）。
const BatchesScreen = lazy(() => import('./batch/BatchesScreen.tsx'));

// u7 帳票（S-5 単位量計量印字記録・S-5a 納入書）。
const UnitWeighingScreen = lazy(() => import('./report/UnitWeighingScreen.tsx'));
const DeliveryNoteScreen = lazy(() => import('./report/DeliveryNoteScreen.tsx'));

function Lazy({ children }: { readonly children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <p className="list-state" role="status">
          読み込み中です…
        </p>
      }
    >
      {children}
    </Suspense>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginScreen />} />
      <Route element={<AuthGate />}>
        <Route path="/" element={<MenuScreen />} />
        <Route
          path="/masters/contracts"
          element={
            <Lazy>
              <ContractsScreen />
            </Lazy>
          }
        />
        <Route
          path="/masters/mixes"
          element={
            <Lazy>
              <MixesScreen />
            </Lazy>
          }
        />
        <Route
          path="/masters/bins"
          element={
            <Lazy>
              <BinsScreen />
            </Lazy>
          }
        />
        <Route
          path="/settings/company"
          element={
            <Lazy>
              <CompanyScreen />
            </Lazy>
          }
        />
        <Route
          path="/plans"
          element={
            <Lazy>
              <PlansScreen />
            </Lazy>
          }
        />
        <Route
          path="/slips"
          element={
            <Lazy>
              <SlipsScreen />
            </Lazy>
          }
        />
        <Route
          path="/batches"
          element={
            <Lazy>
              <BatchesScreen />
            </Lazy>
          }
        />
        <Route
          path="/reports/unit-weighing"
          element={
            <Lazy>
              <UnitWeighingScreen />
            </Lazy>
          }
        />
        <Route
          path="/reports/delivery-note"
          element={
            <Lazy>
              <DeliveryNoteScreen />
            </Lazy>
          }
        />
        <Route
          path="*"
          element={
            <Lazy>
              <NotFoundScreen />
            </Lazy>
          }
        />
      </Route>
    </Routes>
  );
}

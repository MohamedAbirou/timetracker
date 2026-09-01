import DashboardPage from "@/pages/DashboardPage";
import LoginPage from "@/pages/LoginPage";
import { useAppStore } from "@/store/useAppStore";
import type { AppState } from "@shared/types";
import { JSX, useEffect } from "react";
import icon from "../resources/azora.png";

function App(): JSX.Element {
  const { user, isLoading, loadInitialState } = useAppStore();

  useEffect(() => {
    console.log(
      "[App] Mounting — setting up IPC listeners and loading initial state",
    );
    loadInitialState();

    const unsubStatus = window.api.onStatusUpdate((_event, data) => {
      console.log("[App] IPC event: status:update received");
      useAppStore.getState().updateFromBroadcast(data as AppState);
    });

    const unsubIp = window.api.onIpWarning((_event, data) => {
      const { warning } = data as { warning: boolean };
      console.log(`[App] IPC event: ip:warning — warning: ${warning}`);
      useAppStore.setState({ ipWarning: warning });
    });

    const unsubSync = window.api.onSyncStatus((_event, data) => {
      const { pending } = data as { pending: number };
      console.log(`[App] IPC event: sync:status — pending: ${pending}`);
      useAppStore.setState({ syncPending: pending });
    });

    const unsubAuthError = window.api.onAuthError((_event, data) => {
      const { message } = data as { message: string };
      console.log(`[App] IPC event: auth:error — ${message}`);
      useAppStore.setState({
        user: null,
        orgsRequired: false,
        organizations: [],
        currentOrgId: null,
        checkInTime: null,
        checkOutTime: null,
        isPaused: false,
        pauseEvents: [],
        totalPausedSeconds: 0,
        ipWarning: false,
        screenshotPermission: false,
        syncPending: 0,
        isLoading: false,
        error: message,
      });
    });

    const unsubScreenshot = window.api.onScreenshotPermission(
      (_event, data) => {
        const { canCapture } = data as { canCapture: boolean };
        console.log(
          `[App] IPC event: screenshot:permission — canCapture: ${canCapture}`,
        );
        useAppStore.setState({ screenshotPermission: canCapture });
      },
    );

    return () => {
      console.log("[App] Unmounting — cleaning up IPC listeners");
      unsubStatus();
      unsubIp();
      unsubSync();
      unsubAuthError();
      unsubScreenshot();
    };
  }, [loadInitialState]);

  // Loading
  if (isLoading && !user) {
    console.log("[App] Render: loading state (no user yet)");
    return (
      <div className="flex items-center justify-center h-full bg-surface-dim">
        <div className="text-center animate-fade-in">
          <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-primary/10">
            <img src={icon} className="w-7 h-7 object-contain" />
          </div>
          <div className="w-5 h-5 border-2 border-primary/30 border-t-primary rounded-full animate-spin mx-auto" />
        </div>
      </div>
    );
  }

  if (!user) {
    console.log("[App] Render: no user — showing LoginPage");
    return <LoginPage />;
  }

  console.log(`[App] Render: user ${user.fullName} — showing DashboardPage`);
  return <DashboardPage />;
}

export default App;

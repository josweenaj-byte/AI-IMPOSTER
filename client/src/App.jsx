import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ROUTES } from './routes';
import ArenaGatePage from './pages/ArenaGatePage';
import ParticipantPage from './pages/ParticipantPage';
import BigScreenPage from './pages/BigScreenPage';
import AdminPage from './pages/AdminPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path={ROUTES.GATE} element={<ArenaGatePage />} />
        <Route path={ROUTES.JOIN_LIVE} element={<ParticipantPage arena="live" />} />
        <Route path={ROUTES.JOIN_TEST} element={<ParticipantPage arena="test" />} />
        <Route path={ROUTES.BIG_SCREEN_LIVE} element={<BigScreenPage arena="live" />} />
        <Route path={ROUTES.BIG_SCREEN_TEST} element={<BigScreenPage arena="test" />} />
        <Route path={ROUTES.ADMIN} element={<AdminPage />} />
        <Route path="*" element={<Navigate to={ROUTES.GATE} replace />} />
      </Routes>
    </BrowserRouter>
  );
}

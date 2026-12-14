import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ParticipantPage from './pages/ParticipantPage';
import BigScreenPage from './pages/BigScreenPage';
import AdminPage from './pages/AdminPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<ParticipantPage />} />
        <Route path="/screen" element={<BigScreenPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

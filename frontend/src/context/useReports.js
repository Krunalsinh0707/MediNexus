import { createContext, useContext } from 'react';

export const ReportContext = createContext();

export const useReports = () => useContext(ReportContext);

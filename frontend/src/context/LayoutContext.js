import { createContext, useContext } from 'react';

export const LayoutContext = createContext({ toggleSidebar: () => {} });

export const useLayout = () => useContext(LayoutContext);

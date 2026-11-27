import { motion, useReducedMotion } from 'framer-motion';

export default function EthraPageTransition({ children, routeKey }) {
  const reduceMotion = useReducedMotion();
  if (reduceMotion) return <>{children}</>;

  return (
    <motion.div
      key={routeKey}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

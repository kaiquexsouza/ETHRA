import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';

export function EthraReveal({ children, className = '', delay = 0, as = 'div' }) {
  const reduce = useReducedMotion();
  const Component = as === 'section' ? motion.section : motion.div;
  return (
    <Component
      className={cn(className)}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.22, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </Component>
  );
}

export function EthraPresence({ children, className = '' }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={cn(className)}
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={reduce ? { duration: 0 } : { duration: 0.18 }}
    >
      {children}
    </motion.div>
  );
}

import React, { useEffect, useRef, useState } from "react";

 import { Box, Typography, Paper } from "@mui/material";

 /**
  * Server-authoritative timer display.
  * Props:
  *  - timeLimit: number | null  (remaining seconds from server)
+ *  - paused: boolean            (when true, stop visual smoothing)
  *  - showLabel: boolean
  */
 export default function Timer({
   timeLimit = null,
  paused = false,
   showLabel = true,
 }) {
   const [remaining, setRemaining] = useState(
     typeof timeLimit === "number" ? Math.max(0, Math.floor(timeLimit)) : null
   );
   const lastServerVal = useRef(remaining);

   // Update display on server pushes
   useEffect(() => {
     if (typeof timeLimit === "number") {
       const v = Math.max(0, Math.floor(timeLimit));
       setRemaining(v);
       lastServerVal.current = v;
     } else {
       setRemaining(null);
       lastServerVal.current = null;
     }
   }, [timeLimit]);

   // (Optional) smooth visual tick between server updates (does not change truth)
   useEffect(() => {

    if (remaining == null || paused) return;   // <-- stop smoothing when paused
     let raf = 0;
     let last = performance.now();
     const tick = (now) => {
       const dt = (now - last) / 1000;
       last = now;
       setRemaining((r) => {
         if (r == null) return r;
         // Don't drift below last server value unexpectedly — clamp at 0
         const next = Math.max(0, r - dt);
         return next;
       });
       raf = requestAnimationFrame(tick);
     };
     raf = requestAnimationFrame(tick);
     return () => cancelAnimationFrame(raf);
 // restart smoothing when server value changes
  }, [lastServerVal.current, paused]); // also restart when pause toggles

   if (remaining == null) return null;

   function format(sec) {
     const s = Math.max(0, Math.floor(Number(sec) || 0));
     const hh = Math.floor(s / 3600);
     const mm = Math.floor((s % 3600) / 60).toString().padStart(2, "0");
     const ss = Math.floor(s % 60).toString().padStart(2, "0");
     return hh > 0 ? `${hh.toString().padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
   }

   const low = remaining <= 30;

   const cardBg = low ? "#3A1E1E" : "#2A2A2A";
   const textColor = low ? "#FF5C5C" : "#FFFFFF";
   const labelColor = "#A3A3A3";
   const borderColor = low ? "rgba(255, 92, 92, 0.4)" : "rgba(255,255,255,0.1)";
   const glow = low ? "0 0 10px rgba(255, 92, 92, 0.3)" : "0 0 6px rgba(22, 136, 62, 0.3)";

   return (
     <Box aria-live="polite" sx={{ position: "fixed", top: 16, right: 16, zIndex: 2000 }}>
       <Paper
         elevation={6}
         sx={{
           p: 1.2,
           minWidth: 110,
           textAlign: "center",
           bgcolor: cardBg,
           border: `1px solid ${borderColor}`,
           boxShadow: glow,
           borderRadius: "0.5rem",
         }}
       >
         {showLabel && (
           <Typography variant="caption" sx={{ display: "block", color: labelColor }}>
             Preostalo
           </Typography>
         )}
         <Typography variant="h6" sx={{ fontWeight: 700, color: textColor }}>
           {format(remaining)}
         </Typography>
        {paused && (<Typography variant="caption" sx={{ color: "#aaa" }}>paused</Typography>)} 
       </Paper>
     </Box>
   );
 }

ShadowGrid — Stealth Guard Search AI
A mobile-friendly 2D stealth-grid game built with React, TypeScript, HTML5 Canvas, and Web Audio API. Four autonomous guards patrol 3 handcrafted facility sectors using wall-occluded vision cones, hearing ranges, radio alerts, and a finite state machine (PATROL, SUSPICIOUS, CHASE, SEARCH, RETURN).
Key Features
Zero-Cheat AI: Guards never read the player's real position—they only reason from sightings, footsteps, and thrown decoys.
Suspicion Heatmap (H): Toggle a live thermal overlay showing BFS probability spread, Last Seen markers, and coordinated A* search routes.
Smart vs Simple Mode: Compare radio-coordinated guards against solo guards that give up after losing sight.
3D Directional Audio: Spatialized Web Audio footsteps with wall occlusion and distance falloff.
Desktop & Mobile Ready: Smooth touch joystick, D-pad, compact landscape side-rails, fullscreen support, and PWA installability.
Run Locally: npm install && npm run dev

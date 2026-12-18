// Configuração pública do Supabase (a chave "anon" é pública; o acesso é só de leitura via RLS)
window.CANCIONEIRO_CONFIG = {
  SUPABASE_URL: 'https://hmfjbyiesghqhwhqgnem.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhtZmpieWllc2docWh3aHFnbmVtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA0MjAyMDksImV4cCI6MjEwNTk5NjIwOX0.JY9Q2vQ4sk6uTMdo9Ue7LX4pkAf8lHnN5jotBkkFC8A',
  VAPID_PUBLIC_KEY: 'BGzdzXE6Tbak5Kd3YXjKOr9_EJHJX-zn804Yb51hDf3ai5l3Bxfp5YLDgtLqahJijE0RzMWAkRCkiSKgIgzPeEc', // notificações push (pública; a privada é o segredo VAPID_PRIVATE_KEY da função push)
};

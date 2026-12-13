import { de } from '@/lib/de';
import { isSupabaseConfigured } from '@/lib/supabase';
import { PlaceholderScreen } from '@/ui/PlaceholderScreen';

export default function ShoppingListScreen() {
  return (
    <PlaceholderScreen
      text={de.placeholder.shoppingList}
      hint={isSupabaseConfigured ? undefined : de.config.missingSupabase}
    />
  );
}

"""drug_ui.py: the taps a student makes in the drug drawer (world/js/drug_drawer.js), as selectors, for the checks that give drugs.

The case panel's Drugs tab opens the drawer over the room (the #orKit sheet, tab "drugs"). There: the drug's tile, the dose on
the keypad, the unit, then "Draw up and label only" (the syringe goes on the cart and the worktop) or "Draw up, label and give".
A drawn syringe is given with its Give button in the drawer. Each list is tapped in order by the caller (sync or async)."""
OPEN = '#caseHud [data-tab="drugs"]'
DD = "#orKit"


CLOSE = f"{DD} [data-close]"      # the drawer's own close button; a refused draw leaves the pad open with the reason, as it would for a student
STILL_OPEN = "!document.getElementById('orKit').hidden"


def amount_text(amount):
    """What is typed on the keypad: 2 -> "2", 0.6 -> "0.6", 200.0 -> "200"."""
    a = float(amount)
    return str(int(a)) if a == int(a) else repr(a)


def draw_taps(drug, amount, unit, give=False):
    """From the open drawer (tiles): the tile, each keypad key, the unit, the draw button."""
    return [f'{DD} [data-drug="{drug}"]'] + [f'{DD} [data-key="{k}"]' for k in amount_text(amount)] + [f'{DD} [data-unit="{unit}"]', f'{DD} [data-draw="{"give" if give else "cart"}"]']


def give_row(label):
    """The drawn-up row in the drawer whose label names this drug (use with has_text=label, then [data-give])."""
    return f"{DD} .syr"

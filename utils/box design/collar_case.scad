// ============================================================
// Boitier collier bovin — ETANCHE (sans percage d'antenne ni de port)
// Composants sur carte perforee: ESP32-WROOM-32, RFM95W, LSM6DS3,
// regulateur de tension, module de charge TP4056 + batterie 18650
// Etancheite: joint plat (mastic silicone / mousse adhesive) sur la
// levre + rondelles d'etancheite sous chaque vis. Pas de port USB ni
// de trou d'antenne dans la coque -> ouverture par devissage pour
// charger / entretenir.
// Unites: mm
// ============================================================

part = "preview"; // "base" | "lid" | "preview" (surcharge via -D part="...")
explode = 0;       // ecart vertical eclate entre base et couvercle (mm)

// ---------- Parametres modifiables ----------
wall      = 2.5;    // epaisseur des parois (renforcee pour l'etancheite)
floor_t   = 2.5;     // epaisseur du fond
lid_t     = 3;       // epaisseur du couvercle
corner_r  = 6;      // rayon des coins exterieurs

// Batterie 18650
batt_d     = 18.6;
batt_r     = batt_d/2;
batt_l     = 65.5;
batt_clear = 1.0;    // jeu radial/longitudinal autour de la batterie

// Carte perforee (perfboard) portant ESP32-WROOM-32 + RFM95W + LSM6DS3
// + regulateur + module de charge TP4056 (tous montes sur cette meme carte)
board_l   = 80;
board_w   = 60;
board_t   = 1.6;
board_gap = 3;        // espace entre la baie carte et la baie batterie
component_h = 10;     // hauteur libre au-dessus de la carte (modules, soudures, fils)

// Entretoises (standoffs) sous la carte
standoff_h = 4;
standoff_d = 5;
pilot_d    = 2.2;    // avant-trou dans le standoff (vis autotaraudeuse M2.5), BORGNE (n'atteint pas l'exterieur)
clear_d    = 2.8;    // trou de passage dans le couvercle pour la meme vis
standoff_inset = 5;  // recul des entretoises depuis les bords de la carte

// Contre-percage pour rondelle/joint d'etancheite sous chaque tete de vis
washer_d = 6.5;
washer_depth = 1.2;

// Pattes de sangle (aux deux extremites du boitier) — hors de la zone etanche
// Dimensionnees pour une sangle de collier bovin standard (nylon/cuir ~40mm)
strap_w = 42;         // largeur du passage (sangle ~40mm + jeu)
strap_h = 6;          // epaisseur du passage (sangle epaisse/cousue)
strap_tab_len = 12;   // longueur de la patte (surface d'appui de la sangle)
strap_margin_y = 6;   // matiere de renfort de chaque cote du passage (usure/traction)
strap_margin_z = 4;   // matiere de renfort au-dessus/en-dessous du passage

// ---------- Dimensions derivees ----------
inner_l = max(board_l, batt_l + 2*batt_clear) + 4;
inner_w = board_w + board_gap + (batt_d + 2*batt_clear) + 4;
inner_h = max(standoff_h + board_t + component_h, batt_d + 2*batt_clear + 2);

outer_l = inner_l + 2*wall;
outer_w = inner_w + 2*wall;
base_h  = inner_h + floor_t;

// Position Y du centre de la baie batterie (cote droit de la largeur)
batt_cy = wall + board_w + board_gap + batt_r + batt_clear;
// Position Y du centre de la baie carte (cote gauche)
board_cy = wall + board_w/2;

$fn = 48;

module rounded_rect(l, w, r) {
  hull() {
    translate([r, r]) circle(r=r);
    translate([l-r, r]) circle(r=r);
    translate([r, w-r]) circle(r=r);
    translate([l-r, w-r]) circle(r=r);
  }
}

module strap_tab(x_pos, flip) {
  tab_w = strap_w + 2*strap_margin_y;
  tab_z = strap_h + 2*strap_margin_z;
  translate([x_pos, wall + inner_w/2, base_h/2])
    rotate([0,0, flip ? 180 : 0])
    difference() {
      translate([flip ? -strap_tab_len : 0, -tab_w/2, -tab_z/2])
        cube([strap_tab_len, tab_w, tab_z]);
      // passage de sangle arrondi (bords lisses, pas d'arete vive contre la sangle)
      translate([flip ? -strap_tab_len/2 : strap_tab_len/2, 0, 0])
        hull() {
          translate([0, -(strap_w/2 - strap_h/2), 0])
            rotate([0,90,0]) cylinder(h=strap_tab_len+4, r=strap_h/2, center=true);
          translate([0, (strap_w/2 - strap_h/2), 0])
            rotate([0,90,0]) cylinder(h=strap_tab_len+4, r=strap_h/2, center=true);
        }
    }
}

module base() {
  difference() {
    union() {
      linear_extrude(height=base_h)
        rounded_rect(outer_l, outer_w, corner_r);
      strap_tab(0, false);
      strap_tab(outer_l, true);
    }

    // cavite interieure (ouverte en haut)
    translate([wall, wall, floor_t])
      linear_extrude(height=inner_h+5)
        rounded_rect(inner_l, inner_w, max(corner_r-wall,1));

    // avant-trous des 4 entretoises (borgnes, ne debouchent jamais a l'exterieur)
    for (dx = [standoff_inset, board_l-standoff_inset])
      for (dy = [standoff_inset, board_w-standoff_inset])
        translate([wall + (inner_l-board_l)/2 + dx, wall + dy, floor_t+standoff_h-3])
          cylinder(h=6, d=pilot_d);
  }

  // poteaux d'entretoise (pleins, sous la carte)
  for (dx = [standoff_inset, board_l-standoff_inset])
    for (dy = [standoff_inset, board_w-standoff_inset])
      translate([wall + (inner_l-board_l)/2 + dx, wall + dy, floor_t])
        cylinder(h=standoff_h, d=standoff_d);
}

module lid() {
  lip_h = 3;
  lip_shrink = 0.3; // jeu pour un ajustement glissant
  difference() {
    union() {
      linear_extrude(height=lid_t)
        rounded_rect(outer_l, outer_w, corner_r);
      // levre de positionnement qui s'emboite dans la cavite de la base
      translate([wall+lip_shrink, wall+lip_shrink, -lip_h])
        linear_extrude(height=lip_h)
          rounded_rect(inner_l-2*lip_shrink, inner_w-2*lip_shrink, max(corner_r-wall,1));
    }

    // trous de passage pour les vis (alignes sur les entretoises de la base)
    for (dx = [standoff_inset, board_l-standoff_inset])
      for (dy = [standoff_inset, board_w-standoff_inset])
        translate([wall + (inner_l-board_l)/2 + dx, wall + dy, -lip_h-1])
          cylinder(h=lid_t+lip_h+2, d=clear_d);

    // contre-percage cote exterieur: loge une rondelle/joint silicone
    // sous chaque tete de vis pour empecher l'eau de suivre la vis
    for (dx = [standoff_inset, board_l-standoff_inset])
      for (dy = [standoff_inset, board_w-standoff_inset])
        translate([wall + (inner_l-board_l)/2 + dx, wall + dy, lid_t-washer_depth])
          cylinder(h=washer_depth+1, d=washer_d);
  }
}

echo(str("outer_l=", outer_l, " outer_w=", outer_w, " base_h=", base_h, " lid_h=", lid_t, " total_h=", base_h+lid_t));
echo(str("inner_l=", inner_l, " inner_w=", inner_w, " inner_h=", inner_h));

if (part == "base") {
  base();
} else if (part == "lid") {
  lid();
} else {
  // apercu assemble ou eclate (base + couvercle pose dessus)
  color("SteelBlue") base();
  translate([0,0,base_h+explode])
    color([0.9,0.6,0.2,1]) lid();
}

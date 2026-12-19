# 礼盒插画

每个主题对应一张 1344 × 448 的横向三联图。三张相纸共用一个纹理，依次取左、中、右三格。新增主题时以主题 ID 命名 WebP 文件，三格等宽、无边框，主要物体放在画面上半部，单组控制在 160 KB 内。

| 文件 | 左 | 中 | 右 |
| --- | --- | --- | --- |
| default.webp | 花间蝴蝶 | 热气球 | 海边灯塔 |
| christmas.webp | 雪山缆车 | 圣诞树 | 红色木屋 |
| newYear.webp | 弯月 | 午夜钟楼 | 港湾烟花 |
| spring.webp | 红梅 | 灯笼 | 金瓦飞檐 |

## 生成提示词

使用内置 image_gen，每张图使用下列共同提示词加上对应主题段落。原图由 sharp 等比缩放，导出 WebP，质量 78。

A wide horizontal panoramic texture atlas, 3:1 aspect ratio preferred. A precise edge-to-edge triptych of THREE DIFFERENT full-bleed illustrations in equal-width vertical panels. Straight cuts exactly at 1/3 and 2/3, zero spacing, zero borders. Each panel is an independent square holiday landscape, a tiny art print. Consistent elegant hand painted gouache with paper grain, lush graphic shapes, atmospheric light, slightly nostalgic vintage travel poster quality. Clear simple silhouettes and bold color blocks that read at tiny sizes. Main motifs must be very legible in the UPPER HALF of each panel, centered horizontally or just left of center, the lower half ends in soft scenery. No text, symbols as writing, logos, watermarks, margins, people, frames, or photographic mockup.

### default

An enchanting collection of springtime keepsake memories in soft lavender, butter yellow, pastel sage and creamy white. Three clearly different compositions and subjects with a cohesive pastel palette. LEFT: extreme close-up of one beautiful large lavender butterfly with open wings perched on an ivory daisy with a golden center, the butterfly placed in the top left quadrant, other daisies in a sunlit soft chartreuse and sage green meadow. CENTER: a single lilac and pale golden yellow striped hot air balloon with a small woven basket, large and hovering high against a periwinkle blue sky above pillowy warm bright clouds with peach light, the balloon just left of center in the upper half. RIGHT: a tall white lighthouse with dark plum lantern room, lavender stripes and a golden light, rising high on a green coastal headland above gently crashing turquoise sea, distant tiny white sailboat, palest lilac dusk sky, cream clouds and warm peach sunset. Avoid snow, mountains, holiday motifs and repeated subjects.

### christmas

Christmas in a snowy alpine forest. Restricted palette of deep pine teal, airy mint, white snow, golden lights and bright cranberry red accents. LEFT: snow laden dark fir branches framing a very prominent red vintage cable car suspended high against layers of icy mint mountains, snowy valley below. CENTER: a majestic decorated evergreen Christmas tree crowned by a glowing five-point gold star near the top, dotted with vivid red baubles and golden fairy lights, frosty pale mint sky and rolling snow. RIGHT: charming snow-covered red A-frame chalet, steep red roof reaching high up the image, bright golden windows, snow capped dark fir trees, chimney with smoke and snowflakes in a teal twilight sky.

### newYear

New Year's Eve from dusk to midnight at the bay. Deep ultramarine and sapphire blue skies with luminous periwinkle and champagne gold. LEFT: a large luminous golden crescent moon high in a midnight blue sky sprinkled with golden stars, windblown light wisps of indigo clouds, layered blue mountains and still lake. CENTER: an elegant vintage dark blue clock tower with a big glowing cream-gold clock face high in the top third, hands striking twelve, no numerals, starry cobalt sky, indigo rooftops with lights below. RIGHT: one magnificent large exploding golden firework in the upper third with several smaller periwinkle bursts across a midnight blue sky, above a distant sparkling waterfront skyline and dancing reflections on blue water.

### spring

Chinese Spring Festival at dawn. Graceful Chinese ink and color gouache, warm luminous buttery apricot sky, rich cinnabar red, soft peach and gold. LEFT: painterly dark plum branch sweeping diagonally across upper half covered in a profusion of large vermilion five-petal plum blossoms with gold stamens against pale honey sky and hazy layers of terracotta mountains. CENTER: two prominent traditional glowing round red silk Chinese lanterns with fine gold ribs and long gold tassels hanging near the TOP against a golden cream sky, one large, one smaller. A distant misty ochre mountain valley below. RIGHT: close sweeping upturned Chinese palace roof with warm red and gold glazed tiles and a red hanging lantern against a large golden sun in an apricot sky with soft stylized auspicious clouds. No calligraphy.

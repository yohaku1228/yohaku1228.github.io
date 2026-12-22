# キャラクター画像の制作記録

OpenAIの組み込み画像生成ツールで、アプリ用の透過イラストをキャラクターごとに新規生成した。元の集合画像は色・表情・輪郭の参考にした。配信用画像は透過を保った384pxのWebP。 [素材フォルダ](refresh/public/companions/art-v2/)

## 生成した画像の共通指示

Create a newly drawn transparent app character sticker, one single centered subject/group. Match the family-friendly pastel ink-and-gouache aesthetic of the provided Sanrio lineup: warm charcoal contour, creamy whites, subtle hand-painted fills, legible at 32 px. Brand-new pose, never crop the source. Frontal, full body and silhouette, no scenery, no writing, no sticker border, no shadow, true alpha around the whole silhouette, generous clear margins. The described movable ear/paw/prop should read as a clear silhouette and have room around its outer edge. Square canvas.

| 画像 | キャラクター別の指示 |
| --- | --- |
| cloud.webp | Cinnamoroll (Sanrio): white puppy, very long floppy ears extending sideways, sky-blue oval eyes, pink cheeks; each ear clearly outlined and extending away from head; tiny paws and curly tail |
| moon.webp | Kuromi (Sanrio): black two-point jester hood with pink skull, white face, one paw waving out at the side |
| bloom.webp | My Melody (Sanrio): pink rabbit hood with two long pink ears, white face, small flower, one paw upright waving on viewer right |
| ribbon.webp | Hello Kitty (Sanrio): white cat, red ribbon over viewer right ear, red overalls, one paw waving outward |
| pudding.webp | Pompompurin (Sanrio): golden retriever with brown beret, holding a custard pudding with caramel in front |
| leaf.webp | Pochacco (Sanrio): white puppy, black floppy ears, red shirt and one black ear extended upward clear of head |
| drop.webp | Hangyodon (Sanrio): sky turquoise fish character, large round eyes, pink lips and fins visibly extending out from head |
| sprout.webp | Kerokerokeroppi (Sanrio): lime frog, large round eyes on top, red white striped shirt and one raised waving hand |
| stars.webp | Little Twin Stars Kiki and Lala (Sanrio): two pastel twins side by side holding one little gold star in front, boy blue hair, girl pink hair white clothing |

動く部分は [companions.tsx](refresh/src/companions.tsx) で定義する。イラストを入れ替えるときは、そのイラストに合わせて動かす領域と支点も見直す。
